/** Copie locale des fiches et changements en attente, dans IndexedDB, un espace par compte */
export type Op = { k: 'save' | 'patch' | 'remove'; c: string; id: string; o: string; d?: any; gone?: string[] }
export interface Cache {
  load(): Promise<{ snap?: any; ops: [number, Op][] }>
  snap(v: unknown): Promise<void>
  add(op: Op): Promise<number>
  drop(n: number): Promise<void>
  clear(): Promise<void>
}
const ask = <T,>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
export function idbCache(uid: string): Cache {
  let db: Promise<IDBDatabase> | null = null
  const open = () => db ??= new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('yak-' + uid, 1); r.onupgradeneeded = () => { r.result.createObjectStore('snap'); r.result.createObjectStore('ops', { autoIncrement: true }) }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); r.onblocked = () => no(new Error('bloqué')) }).catch(e => { db = null; throw e })
  const st = async (n: 'snap' | 'ops', w = false) => (await open()).transaction(n, w ? 'readwrite' : 'readonly').objectStore(n)
  return {
    async load() { const snap = await ask((await st('snap')).get('v')), s = await st('ops'), [k, v] = await Promise.all([ask(s.getAllKeys()), ask(s.getAll())]); return { snap, ops: k.map((x, i) => [x as number, v[i] as Op]) } },
    async snap(v) { await ask((await st('snap', true)).put(v, 'v')) }, async add(op) { return await ask((await st('ops', true)).add(op)) as number }, async drop(n) { await ask((await st('ops', true)).delete(n)) },
    async clear() { await ask((await st('snap', true)).clear()); await ask((await st('ops', true)).clear()) },
  }
}
