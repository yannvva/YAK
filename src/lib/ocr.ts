import { readFile } from './office.ts'
declare const __DEMO__: boolean
/*
 * Lecture d'une photo, d'un scan ou d'un PDF, sur cet ordinateur : le fichier ne part nulle part.
 * Un PDF qui contient déjà du texte est lu directement ; sinon la page est regardée comme une image.
 */
export type Read = { text: string; pages: number; /** lu sur une image : à relire */ guessed: boolean; /** certitude moyenne, de 0 à 100 */ sure: number }
type Word = { s: string; x: number; y: number; w: number; h: number }
/** Remet les mots en lignes ; un grand vide devient une tabulation, donc une colonne */
export function toLines(words: Word[]): string {
  const l = words.filter(w => w.s.trim()).sort((a, b) => a.y - b.y || a.x - b.x), rows: Word[][] = []
  for (const w of l) { const r = rows.find(r => Math.abs(r[0].y + r[0].h / 2 - (w.y + w.h / 2)) < Math.max(r[0].h, w.h) * .55); if (r) r.push(w); else rows.push([w]) }
  return rows.map(r => r.sort((a, b) => a.x - b.x).reduce((t, w, i) => { if (!i) return w.s.trim(); const p = r[i - 1], gap = w.x - p.x - p.w; return t + (gap > w.h * 1.4 ? '\t' : gap > w.h * .12 || /\s$/.test(p.s) || /^\s/.test(w.s) ? ' ' : '') + w.s.trim() }, '')).join('\n')
}
let worker: Promise<import('tesseract.js').Worker> | null = null, note: (p: number) => void = () => {}
async function look(img: HTMLCanvasElement): Promise<{ text: string; sure: number }> {
  worker ??= (async () => { const [{ createWorker }, w, core] = await Promise.all([import('tesseract.js'), import('tesseract.js/dist/worker.min.js?url'), import('tesseract.js-core/tesseract-core-lstm.wasm.js?url')]), abs = (u: string) => new URL(u, location.href).href; return createWorker('fra', 1, { workerPath: abs(w.default), corePath: abs(core.default), langPath: abs('/ocr'), workerBlobURL: false, gzip: true, logger: m => { if (m.status === 'recognizing text') note(m.progress) } }) })().catch(e => { worker = null; throw e })
  const { data } = await (await worker).recognize(img, {}, { blocks: true, text: true }), words: Word[] = (data.blocks ?? []).flatMap(b => b.paragraphs.flatMap(p => p.lines.flatMap(l => l.words.map(w => ({ s: w.text, x: w.bbox.x0, y: l.bbox.y0, w: w.bbox.x1 - w.bbox.x0, h: l.bbox.y1 - l.bbox.y0 })))))
  return { text: words.length ? toLines(words) : data.text, sure: data.confidence }
}
/** Une photo de téléphone est réduite, une petite image agrandie, et le contraste renforcé */
function prepare(src: CanvasImageSource, w: number, h: number) {
  const k = Math.min(3, Math.max(.2, 2200 / Math.max(w, h))), c = document.createElement('canvas'); c.width = Math.round(w * k); c.height = Math.round(h * k); const g = c.getContext('2d', { willReadFrequently: true })!; g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.filter = 'grayscale(1) contrast(1.25)'; g.drawImage(src, 0, 0, c.width, c.height); return c
}
export async function readDocument(f: File, step: (say: string, part?: number) => void = () => {}): Promise<Read> {
  const ext = f.name.toLowerCase().split('.').pop() ?? '', img = f.type.startsWith('image/')
  if (/^(xlsx|xlsm|docx|csv|tsv|txt|md)$/.test(ext)) { const d = await readFile(f); return { text: d.sheets.length && ext !== 'docx' ? d.sheets.map(s => s.rows.map(r => r.join('\t')).join('\n')).join('\n') : d.text + d.sheets.map(s => '\n' + s.rows.map(r => r.join('\t')).join('\n')).join(''), pages: 1, guessed: false, sure: 100 } }
  if (!img && ext !== 'pdf') throw new Error('Formats acceptés : photo, PDF, Word, Excel ou CSV.')
  if (f.size > 25_000_000) throw new Error('Fichier trop lourd, 25 Mo au maximum.')
  if (__DEMO__) throw new Error('La lecture des photos et des PDF marche dans ta version installée.')
  if (img) {
    let b: ImageBitmap; try { b = await createImageBitmap(f) } catch { throw new Error('Cette image ne s’ouvre pas ici. Une photo d’iPhone (HEIC) doit d’abord être enregistrée en JPEG.') }
    step('Lecture de la photo', 0); note = p => step('Lecture de la photo', p); const r = await look(prepare(b, b.width, b.height)); return { ...r, pages: 1, guessed: true }
  }
  const [pdf, w] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.mjs?url')]); pdf.GlobalWorkerOptions.workerSrc = w.default
  let doc: import('pdfjs-dist').PDFDocumentProxy; try { doc = await pdf.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise } catch (e) { throw new Error((e as Error).name === 'PasswordException' ? 'Ce PDF est protégé par un mot de passe.' : 'Ce PDF ne s’ouvre pas. Il est peut-être abîmé.') }
  const max = Math.min(doc.numPages, 12), out: string[] = [], sure: number[] = []; let guessed = false
  for (let n = 1; n <= max; n++) {
    const page = await doc.getPage(n), view = page.getViewport({ scale: 1 }), t = await page.getTextContent(), words = t.items.flatMap(i => 'str' in i && i.str.trim() ? [{ s: i.str, x: i.transform[4], y: view.height - i.transform[5] - i.height, w: i.width, h: i.height || 9 }] : []), text = toLines(words)
    if (text.replace(/\s/g, '').length > 40) { out.push(text); sure.push(100); continue }
    guessed = true; const say = `Lecture de la page ${n} sur ${max}`; step(say, 0); note = p => step(say, p)
    const v = page.getViewport({ scale: 2 }), c = document.createElement('canvas'); c.width = v.width; c.height = v.height; await page.render({ canvas: c, viewport: v }).promise; const r = await look(prepare(c, c.width, c.height)); out.push(r.text); sure.push(r.sure)
  }
  await doc.loadingTask.destroy(); return { text: out.join('\n'), pages: doc.numPages, guessed, sure: sure.reduce((a, b) => a + b, 0) / (sure.length || 1) }
}
