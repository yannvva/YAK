/** Vidéos montées et musiques choisies : gardées dans ce navigateur, elles survivent à une fermeture. Rien n'est envoyé. */
const KEEP = 24
export type Saved = { id: string; owner: string; flowId: string; projectId?: string; at: string; name: string; caption: string; ext: string; sec: number; size: number; title: string; blob: Blob }
export type Song = { name: string; data: ArrayBuffer }
let db: Promise<IDBDatabase> | null = null
const open = () => db ??= new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('yak-videos', 1); r.onupgradeneeded = () => { r.result.createObjectStore('films', { keyPath: 'id' }); r.result.createObjectStore('sons') }; r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); db = null }; ok(r.result) }; r.onerror = () => { db = null; no(r.error) } })
const run = async <T>(s: 'films' | 'sons', mode: IDBTransactionMode, f: (o: IDBObjectStore) => IDBRequest<T>) => { const t = (await open()).transaction(s, mode), r = f(t.objectStore(s)); return new Promise<T>((ok, no) => { t.oncomplete = () => ok(r.result); t.onabort = t.onerror = () => no(t.error ?? r.error) }) }
/** Les plus récentes d'abord ; au-delà de la limite, les plus anciennes laissent la place */
export const surplus = <T extends { at: string }>(l: T[], keep = KEEP) => [...l].sort((a, b) => b.at.localeCompare(a.at)).slice(keep)
export const films = async (owner: string) => (await run<Saved[]>('films', 'readonly', o => o.getAll())).filter(x => x.owner === owner)
export const dropFilm = (id: string) => run('films', 'readwrite', o => o.delete(id))
export async function keepFilm(x: Saved) { await run('films', 'readwrite', o => o.put(x)); const old = surplus(await films(x.owner)); for (const o of old) await dropFilm(o.id); return old.map(o => o.id) }
export const songOf = (flowId: string) => run<Song | undefined>('sons', 'readonly', o => o.get(flowId))
export const setSong = (flowId: string, s: Song | null) => s ? run('sons', 'readwrite', o => o.put(s, flowId)) : run('sons', 'readwrite', o => o.delete(flowId))
