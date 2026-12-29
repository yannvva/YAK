import { guessDir } from './sort.ts'

/** Un fichier choisi sur l'ordinateur, avec le chemin de ses sous-dossiers */
export type PcFile = { file: File; path: string[] }
const JUNK = /^(\.|~\$|thumbs\.db$|desktop\.ini$|icon\r?$)/i
export const MAXPC = 300
/** Un dossier choisi par le bouton : le nom du dossier choisi lui-même ne compte pas */
export const fromInput = (l: File[]): PcFile[] => l.filter(f => !JUNK.test(f.name)).map(file => ({ file, path: file.webkitRelativePath.split('/').slice(1, -1) }))
type Entry = { isFile: boolean; isDirectory: boolean; name: string; file?(ok: (f: File) => void, no: (e: unknown) => void): void; createReader?(): { readEntries(ok: (l: Entry[]) => void, no: (e: unknown) => void): void } }
/** Dossiers glissés dans la page : lus en entier, sous-dossiers compris */
export async function fromDrop(items: DataTransferItemList): Promise<PcFile[] | null> {
  const top = [...items].map(i => i.webkitGetAsEntry?.() as unknown as Entry | null).filter((e): e is Entry => !!e); if (!top.some(e => e.isDirectory)) return null
  const out: PcFile[] = [], walk = async (e: Entry, path: string[]): Promise<void> => {
    if (out.length >= MAXPC || JUNK.test(e.name)) return
    if (e.isFile) { const f = await new Promise<File>((ok, no) => e.file!(ok, no)).catch(() => null); if (f) out.push({ file: f, path }); return }
    const r = e.createReader!(); for (;;) { const l = await new Promise<Entry[]>((ok, no) => r.readEntries(ok, no)).catch(() => []); if (!l.length) break; for (const x of l) await walk(x, path.concat(x.isDirectory ? x.name : [])) }
  }
  for (const e of top) await walk(e, []); return out
}
/** Le premier sous-dossier donne le dossier dans YAK, sinon le nom du fichier décide */
export const dirOf = (x: { file: { name: string }; path: string[] }) => x.path[0]?.trim().slice(0, 60) || guessDir(x.file.name)
/** Raccourci Google (.gdoc, .gsheet…) laissé par Drive sur l'ordinateur : il devient un lien */
export function shortcut(name: string, text: string): string | null {
  const k = { gdoc: 'document', gsheet: 'spreadsheets', gslides: 'presentation' }[name.split('.').at(-1)?.toLowerCase() ?? '']; if (!k) return null
  try { const j = JSON.parse(text) as { doc_id?: string; url?: string }, id = j.doc_id ?? j.url?.match(/[?&]id=([\w-]+)|\/d\/([\w-]+)/)?.slice(1).find(Boolean); return id && /^[\w-]{10,}$/.test(id) ? `https://docs.google.com/${k}/d/${id}/edit` : null } catch { return null }
}
