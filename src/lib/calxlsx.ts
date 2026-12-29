import { strFromU8, strToU8, unzipSync, zipSync } from 'fflate'
import type { Cell } from './calfile.ts'
// Un modèle Excel garde ses menus, ses couleurs et ses vues : seules les lignes et la liste des projets changent.
const esc = (s: string) => s.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const serial = (d: string) => Math.round((Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) - Date.UTC(1899, 11, 30)) / 864e5)
const cell = (ref: string, s: string, c: Cell) => { const v = typeof c !== 'object' ? c : 'd' in c ? serial(c.d) : (+c.t.slice(0, 2) * 60 + +c.t.slice(3, 5)) / 1440; return v === undefined || v === '' ? `<c r="${ref}" s="${s}"/>` : typeof v === 'number' ? `<c r="${ref}" s="${s}"><v>${v}</v></c>` : `<c r="${ref}" s="${s}" t="inlineStr"><is><t xml:space="preserve">${esc(v.slice(0, 32000))}</t></is></c>` }
const A = 'ABCDEFGHIJKLMNO', LISTS = 'xl/worksheets/sheet3.xml'
/** rows absent : le fichier type, avec ses exemples. Le tableau commence ligne 5, la liste des projets est en colonne E de « Listes ». */
export function fillXlsx(model: Uint8Array, projects: string[], rows?: Cell[][]): Uint8Array<ArrayBuffer> {
  const z = unzipSync(model), S1 = 'xl/worksheets/sheet1.xml', S2 = 'xl/worksheets/sheet2.xml', end = Math.max(2004, (rows?.length ?? 0) + 1104)
  if (rows) {
    let x = strFromU8(z[S1]); const m = x.match(/<row r="5"[\s\S]*?<\/row>/)![0], open = m.match(/<row r="5"([^>]*)>/)![1], st = [...A].map(c => m.match(new RegExp(`<c r="${c}5" s="(\\d+)"`))![1]), last = Math.max(604, rows.length + 104)
    const body = Array.from({ length: last - 4 }, (_, i) => `<row r="${i + 5}"${open}>${st.map((s, k) => cell(A[k] + (i + 5), s, rows[i]?.[k])).join('')}</row>`).join('')
    x = x.slice(0, x.indexOf('<row r="5"')) + body + x.slice(x.indexOf('</sheetData>')); z[S1] = strToU8(x.replaceAll('A1:O604', `A1:O${last}`).replaceAll('A4:O604', `A4:O${last}`).replace(/([A-O])5:([A-O])2004/g, (_, a, b) => `${a}5:${b}${end}`))
    z['xl/workbook.xml'] = strToU8(strFromU8(z['xl/workbook.xml']).replace('$O$604', `$O$${last}`))
  }
  z[LISTS] = strToU8(strFromU8(z[LISTS]).replace(/<c r="E(\d+)" s="(\d+)"[^>]*?(?:\/>|>[\s\S]*?<\/c>)/g, (all, n, s) => +n < 5 ? all : cell('E' + n, s, projects[+n - 5])))
  // Les totaux gardés dans le modèle ne valent plus rien : Excel les recalcule à l'ouverture
  z[S2] = strToU8(strFromU8(z[S2]).replace(/<\/f><v>[^<]*<\/v>/g, '</f>').replace(/<\/f><v\/>/g, '</f>').replace(/\$2004/g, `$${end}`))
  return zipSync(z, { level: 6 }) as Uint8Array<ArrayBuffer>
}
