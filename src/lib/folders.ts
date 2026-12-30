import { fold } from './quick.ts'
/* Dossiers de cet ordinateur ouverts à YAK. C'est le navigateur qui demande l'accord et qui le retire. Rien n'est envoyé tant que tu ne copies pas un fichier. */
export type Local = { id: string; name: string; h: FileSystemDirectoryHandle; /** YAK peut y ajouter des fichiers */ write?: boolean; /** les agents peuvent y chercher */ ai?: boolean; projectId?: string; at: string }
type H = FileSystemHandle & { queryPermission(o: { mode: string }): Promise<PermissionState>; requestPermission(o: { mode: string }): Promise<PermissionState> }
export const canFolders = () => typeof window !== 'undefined' && 'showDirectoryPicker' in window
const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('yak-dossiers', 1); r.onupgradeneeded = () => { r.result.createObjectStore('d', { keyPath: 'id' }) }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
const run = async <T>(m: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>) => { const db = await open(); try { return await new Promise<T>((ok, no) => { const r = f(db.transaction('d', m).objectStore('d')); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) }) } finally { db.close() } }
export const folders = () => run<Local[]>('readonly', s => s.getAll()).catch(() => [] as Local[])
export const keepFolder = (x: Local) => run('readwrite', s => s.put(x)), dropFolder = (id: string) => run('readwrite', s => s.delete(id))
export const allowedNow = async (x: Local, ask = false) => { const o = { mode: x.write ? 'readwrite' : 'read' }, h = x.h as unknown as H; try { return (await h.queryPermission(o)) === 'granted' || ask && (await h.requestPermission(o)) === 'granted' } catch { return false } }
export const pickFolder = (write: boolean) => (window as unknown as { showDirectoryPicker(o: object): Promise<FileSystemDirectoryHandle> }).showDirectoryPicker({ mode: write ? 'readwrite' : 'read' })
export type Entry = { name: string; dir: boolean; h: FileSystemFileHandle | FileSystemDirectoryHandle; path: string }
const JUNK = /^(\.|~\$|thumbs\.db$|desktop\.ini$|node_modules$|\$recycle)/i
export async function listDir(h: FileSystemDirectoryHandle, path = ''): Promise<Entry[]> { const l: Entry[] = []; for await (const x of (h as unknown as { values(): AsyncIterable<FileSystemFileHandle | FileSystemDirectoryHandle> }).values()) { if (!JUNK.test(x.name)) l.push({ name: x.name, dir: x.kind === 'directory', h: x, path: path ? `${path}/${x.name}` : x.name }); if (l.length >= 3000) break } return l.sort((a, b) => +b.dir - +a.dir || a.name.localeCompare(b.name, 'fr', { numeric: true })) }
/** Tous les fichiers dont le nom ou le dossier contient les mots, jusqu'à six niveaux */
export async function findIn(h: FileSystemDirectoryHandle, words: string[], max = 60, need = words.length): Promise<(Entry & { hit: number })[]> {
  const out: (Entry & { hit: number })[] = [], end = Date.now() + 6000; let seen = 0
  const walk = async (d: FileSystemDirectoryHandle, path: string, deep: number): Promise<void> => { if (deep > 6 || seen > 20_000 || Date.now() > end) return; for (const x of await listDir(d, path).catch(() => [])) { seen++; if (x.dir) { await walk(x.h as FileSystemDirectoryHandle, x.path, deep + 1); continue } const n = fold(x.path), hit = words.filter(w => n.includes(w)).length; if (hit >= need && hit) out.push({ ...x, hit }) } }
  await walk(h, '', 0); return out.sort((a, b) => b.hit - a.hit).slice(0, max)
}
export async function writeIn(d: FileSystemDirectoryHandle, f: File) { let name = f.name; for (let i = 2; ; i++) { const there = await d.getFileHandle(name).then(() => true, () => false); if (!there) break; name = f.name.replace(/(\.\w+)?$/, ` (${i})$1`) } const h = await d.getFileHandle(name, { create: true }), w = await h.createWritable(); await w.write(f); await w.close(); return name }
const STOP = new Set('dans avec pour quoi quel quelle quels quelles fichier fichiers dossier dossiers document documents ordinateur trouve cherche ouvre lis regarde montre donne resume moi mon mes ton tes son ses les des une est sont que qui sur par plus tout tous cette ces fait faire peux veux stp merci contient'.split(' '))
/** Mots utiles d'une question, pour retrouver un fichier par son nom */
export const fileWords = (q: string) => [...new Set(fold(q).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOP.has(w)))].slice(0, 8)
/** Demande qui parle d'un fichier de l'ordinateur */
export const wantsFile = (q: string) => /\b(fichiers?|dossiers?|ordinateur|pdf|excel|word|plans?|cctp|dpgf|contrats?|docx?|xlsx?|scan)\b/.test(fold(q))
