import { COLLS, type Coll, type Data, type Project, type Store } from '../types.ts'
import { FACTS } from './known.ts'

/*
 * Mode réel sur cet ordinateur, sans compte : les données restent dans ce navigateur (IndexedDB).
 * Le coffre garde son chiffrement. Pense à la sauvegarde : vider le navigateur efface tout.
 */
const open = () => new Promise<IDBDatabase>((ok, no) => { const r = indexedDB.open('yak-local', 1); r.onupgradeneeded = () => { r.result.createObjectStore('colls'); r.result.createObjectStore('files') }; r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
const ask = <T>(r: IDBRequest<T>) => new Promise<T>((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error) })
const COLOR: Record<string, string> = { DCR: '#0071E3', BearPop: '#D92D63', RYTU: '#6E4AE2', Plele: '#0B8A62', VanderK: '#C4540A' }
/** Première ouverture : seulement ce qui est public sur les sites. Aucun chiffre, client ou message inventé. */
const first = (): Partial<Data> => ({ projects: [{ name: 'DCR', project: { kind: 'btp', description: 'Entreprise de bâtiment' } }, ...FACTS.filter(f => f.name !== 'DCR')].map(f => ({ id: f.name.toLowerCase(), name: f.name, color: COLOR[f.name] ?? '#0A7C92', status: 'actif', createdAt: new Date().toISOString(), ...('host' in f && { url: 'https://' + f.host }), ...f.project }) as Project) })
/** Les données de ce navigateur restent en place, en copie de secours */
export const done = () => { try { localStorage.setItem('yak-repris', '1') } catch { /* proposé de nouveau */ } }
/** Projets connus, avec ce qui est public sur leurs sites */
export const knownProjects = () => first().projects as Project[]
/** Données laissées par le mode sans compte, à reprendre dans un vrai compte */
export async function leftover(): Promise<{ rows: [Coll, { id: string }][]; file(path: string): Promise<Blob | undefined>} | null> {
  try {
    if (localStorage.getItem('yak-repris')) return null
    if (indexedDB.databases && !(await indexedDB.databases()).some(d => d.name === 'yak-local')) return null
    const db = await open(), st = (n: 'colls' | 'files') => db.transaction(n).objectStore(n), rows = (await Promise.all(COLLS.filter(c => !['sync', 'checks', 'trash', 'usage'].includes(c)).map(async c => ((await ask<{ id: string }[] | undefined>(st('colls').get(c))) ?? []).map(x => [c, x] as [Coll, { id: string }])))).flat()
    return rows.some(r => r[0] !== 'projects') || rows.length > 5 ? { rows, file: p => ask<Blob | undefined>(st('files').get(p.replace('local/', ''))) } : null
  } catch { return null }
}
export const FILES = () => `${location.origin}/fichier-local/`
export async function localStore(): Promise<Store & { file(id: string): Promise<Blob | undefined> }> {
  const db = await open(), data = Object.fromEntries(COLLS.map(c => [c, []])) as unknown as Data, tx = (s: 'colls' | 'files', m: IDBTransactionMode = 'readonly') => db.transaction(s, m).objectStore(s), tab = 'BroadcastChannel' in globalThis ? new BroadcastChannel('yak-local') : null, subs = new Map<Coll, (r: any, sure: boolean) => void>()
  const read = async (c: Coll) => { const v = await ask<Data[Coll] | undefined>(tx('colls').get(c)); if (v) (data as any)[c] = v; return !!v }
  const had = await Promise.all(COLLS.map(read)); navigator.storage?.persist?.().catch(() => {})
  let last: Promise<unknown> = Promise.resolve()
  const write = (cs: Coll[]) => { for (const c of cs) subs.get(c)?.([...data[c]], true); const p = last.catch(() => {}).then(async () => { const s = tx('colls', 'readwrite'); await Promise.all(cs.map(c => ask(s.put(structuredClone(data[c]), c)))); tab?.postMessage(cs) }); last = p; return p as Promise<void> }
  if (!had.some(Boolean)) { const f = first(); Object.assign(data, f); await write(Object.keys(f) as Coll[]) }
  // Deux onglets ouverts restent d'accord
  tab?.addEventListener('message', async e => { for (const c of e.data as Coll[]) { await read(c); subs.get(c)?.([...data[c]], true) } })
  return {
    subscribe(c, next) { subs.set(c, next); next([...data[c]] as any, true); return () => { subs.delete(c) } },
    save(c, item) { const rows = data[c] as { id: string }[], i = rows.findIndex(r => r.id === item.id); (data as any)[c] = i < 0 ? [...rows, item] : rows.map(r => r.id === item.id ? item : r); return write([c]) },
    async patch(c, id, part) { const rows = data[c] as { id: string }[], i = rows.findIndex(r => r.id === id); if (i < 0) return; const x = { ...rows[i], ...part } as Record<string, unknown> & { id: string }; for (const k of Object.keys(x)) if (x[k] === undefined) delete x[k]; (data as any)[c] = rows.map(r => r.id === id ? x : r); return write([c]) },
    remove(items) { for (const [c, id] of items) (data as any)[c] = (data[c] as { id: string }[]).filter(r => r.id !== id); return write([...new Set(items.map(i => i[0]))]) },
    async createVault(meta) { if (data.meta.length) throw new Error('Un coffre existe déjà.'); data.meta = [meta]; return write(['meta']) },
    async rekey(meta, secrets) { data.meta = [meta]; if (secrets.length) data.secrets = secrets; return write(['meta', 'secrets']) },
    async upload(file) { const id = crypto.randomUUID(); await ask(tx('files', 'readwrite').put(file, id)); return { url: FILES() + id, path: 'local/' + id } },
    async removeFile(path) { await ask(tx('files', 'readwrite').delete(path.replace('local/', ''))) },
    async readFile(path) { const b = await ask<Blob | undefined>(tx('files').get(path.replace('local/', ''))); if (!b) throw new Error('Ce fichier n’est plus sur cet ordinateur.'); return b },
    file: id => ask<Blob | undefined>(tx('files').get(id)),
  }
}
