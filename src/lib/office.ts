import { strFromU8, unzipSync } from 'fflate'
import { table } from './amazon.ts'

type Sheet = { name: string; rows: string[][] }
export type Parsed = { sheets: Sheet[]; text: string }
const MAX = 15_000_000
const parse = (s: string) => new DOMParser().parseFromString(s, 'application/xml')
const tags = (n: Document | Element, t: string) => [...n.getElementsByTagNameNS('*', t)]
const col = (r: string) => [...r.replace(/\d+/g, '')].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1
/** Date Excel : nombre de jours depuis le 30/12/1899 */
const serial = (n: number) => new Date(Date.UTC(1899, 11, 30) + Math.round(n) * 864e5).toISOString().slice(0, 10)
/** Date, heure ou les deux, selon le format de la cellule */
const moment = (n: number, f: string) => { const m = Math.round(n * 1440), h = `${String(Math.floor(m % 1440 / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`; return n < 1 && /h/i.test(f) ? h : /h/i.test(f) && m % 1440 ? `${serial(Math.floor(m / 1440))} ${h}` : serial(Math.floor(n)) }
const isDate = (f: string) => /[dmy]/i.test(f.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '')) && !/^general$/i.test(f)

function unzip(b: Uint8Array) {
  let size = 0
  try { return unzipSync(b, { filter: f => { size += f.originalSize; if (size > 80_000_000) throw new Error('gros'); return /\.(xml|rels)$/.test(f.name) } }) } catch (e) { throw new Error((e as Error).message === 'gros' ? 'Ce fichier est trop lourd une fois ouvert.' : 'Fichier illisible. Enregistre-le de nouveau en .xlsx ou .docx.') }
}
function readXlsx(b: Uint8Array): Sheet[] {
  const z = unzip(b), get = (p: string) => z[p] ? parse(strFromU8(z[p])) : null, wb = get('xl/workbook.xml'); if (!wb) throw new Error('Ce n’est pas un classeur Excel .xlsx.')
  const shared = tags(get('xl/sharedStrings.xml') ?? parse('<a/>'), 'si').map(s => tags(s, 't').filter(t => (t.parentNode as Element).localName !== 'rPh').map(t => t.textContent).join(''))
  const st = get('xl/styles.xml'), own = new Map(st ? tags(st, 'numFmt').map(f => [f.getAttribute('numFmtId'), f.getAttribute('formatCode') ?? '']) : []), xfs = st ? tags(tags(st, 'cellXfs')[0] ?? parse('<a/>'), 'xf').map(x => { const id = x.getAttribute('numFmtId') ?? '0'; const f = own.get(id) ?? ''; return +id >= 14 && +id <= 17 ? 'd' : +id >= 18 && +id <= 21 ? 'h' : id === '22' ? 'dh' : isDate(f || 'general') ? f.replace(/"[^"]*"|\[[^\]]*\]|\\./g, '') : '' }) : []
  const rel = new Map(tags(get('xl/_rels/workbook.xml.rels') ?? parse('<a/>'), 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target')!.replace(/^\/?(xl\/)?/, 'xl/')]))
  return tags(wb, 'sheet').filter(s => !/hidden/i.test(s.getAttribute('state') ?? '')).flatMap(s => {
    const d = get(rel.get(s.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ?? s.getAttribute('r:id')) ?? ''); if (!d) return []
    const rows = tags(d, 'row').slice(0, 20_000).map(r => { const out: string[] = []; tags(r, 'c').forEach((c, k) => { const v = tags(c, 'v')[0]?.textContent ?? '', t = c.getAttribute('t'), i = c.getAttribute('r') ? col(c.getAttribute('r')!) : k; if (i > 200) return; out[i] = t === 's' ? shared[+v] ?? '' : t === 'inlineStr' ? tags(c, 't').map(x => x.textContent).join('') : t === 'b' ? v === '1' ? 'oui' : 'non' : t === 'e' ? '' : v && !t && xfs[+(c.getAttribute('s') ?? -1)] ? moment(+v, xfs[+c.getAttribute('s')!]) : v }); return Array.from(out, x => (x ?? '').trim()) }).filter(r => r.some(Boolean))
    return rows.length ? [{ name: s.getAttribute('name') ?? 'Feuille', rows }] : []
  })
}
function readDocx(b: Uint8Array): Parsed {
  const z = unzip(b), f = z['word/document.xml']; if (!f) throw new Error('Ce n’est pas un document Word .docx.')
  const body = tags(parse(strFromU8(f)), 'body')[0], sheets: Sheet[] = [], lines: string[] = []
  const text = (n: Element) => tags(n, '*').map(x => x.localName === 't' ? x.textContent : x.localName === 'tab' ? '\t' : x.localName === 'br' ? '\n' : '').join('').trim()
  // Une puce vient du paragraphe lui-même ou de son style (« Liste à puces »). Les titres numérotés n'en sont pas.
  const listed = new Set(z['word/styles.xml'] ? tags(parse(strFromU8(z['word/styles.xml'])), 'style').filter(x => tags(x, 'numPr').length && !tags(x, 'outlineLvl').length).map(x => x.getAttribute('w:styleId')) : []), bullet = (p: Element) => tags(p, 'numPr').length > 0 || listed.has(tags(p, 'pStyle')[0]?.getAttribute('w:val') ?? '')
  for (const n of [...body.children]) {
    if (n.localName === 'tbl') { const rows = tags(n, 'tr').map(r => [...r.children].filter(c => c.localName === 'tc').map(c => tags(c, 'p').map(text).filter(Boolean).join(' '))).filter(r => r.some(Boolean)); if (rows.length > 1) sheets.push({ name: `Tableau ${sheets.length + 1}`, rows }); lines.push(rows.map(r => r.join(' | ')).join('\n')) }
    else for (const p of n.localName === 'p' ? [n] : tags(n, 'p')) { const t = text(p); if (t) lines.push((bullet(p) ? '- ' : '') + t) }
  }
  return { sheets, text: lines.join('\n') }
}
/** Lit un fichier dans le navigateur, sans l'envoyer nulle part */
export async function readFile(f: File): Promise<Parsed> {
  if (f.size > MAX) throw new Error('Fichier trop lourd, 15 Mo au maximum.')
  const ext = f.name.toLowerCase().split('.').pop()
  if (ext === 'xlsx' || ext === 'xlsm') { const sheets = readXlsx(new Uint8Array(await f.arrayBuffer())); return { sheets, text: sheets.map(s => `${s.name}\n${s.rows.map(r => r.join(' | ')).join('\n')}`).join('\n\n') } }
  if (ext === 'docx') return readDocx(new Uint8Array(await f.arrayBuffer()))
  if (ext === 'csv' || ext === 'tsv' || ext === 'txt' || ext === 'md' || ext === 'log') { const b = await f.arrayBuffer(); let t: string; try { t = new TextDecoder('utf-8', { fatal: true }).decode(b) } catch { t = new TextDecoder('windows-1252').decode(b) } const rows = ext === 'csv' || ext === 'tsv' ? table(t) : []; return { sheets: rows.length > 1 ? [{ name: f.name, rows }] : [], text: t } }
  throw new Error(ext === 'xls' || ext === 'doc' ? 'Ancien format. Dans Excel ou Word, enregistre le fichier en .xlsx ou .docx.' : 'Formats acceptés : .xlsx, .docx, .csv, .txt et .md.')
}
