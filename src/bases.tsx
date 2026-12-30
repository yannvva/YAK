import { useRef, useState } from 'react'
import { newId, useApp } from './ctx'
import { useMcp } from './mcp'
import { askSite, baseId, basesOf, FIRE_SCOPES, FIRE_SECRET, fireProjects, fireRows, fireTables, keySecret, noted, rowsIn, siteTables, SQL_TABLES, SQL_USERS, sqlRows, tablesIn, type Linked } from './lib/bases'
import { supaProjects, type Conn } from './lib/mcp'
import { local, localToken } from './lib/local'
import { seal, unseal } from './lib/vault'
import { GOOGLE_SECRET, googleId } from './lib/google'
import { today } from './lib/logic'
import type { Base } from './types'

let fire: { iv: string; conn: Conn } | null = null
type Found = { kind: 'supabase' | 'firebase'; ref: string; name: string }
/** Lit les bases reliées. Rien n'est jamais écrit dedans, et le contenu des tables n'est pas gardé. */
export function useBases() {
  const { own, vault, store, demo, remove, toast } = useApp(), mcp = useMcp(), [busy, setBusy] = useState<string[]>([]), live = useRef(own); live.current = own; const list = basesOf(own), supa = mcp.linked.some(x => x.key === 'supabase'), google = own.secrets.find(s => s.id === FIRE_SECRET)
  const open = async (id: string) => { const s = live.current.secrets.find(x => x.id === id); if (!s) throw new Error('Clé absente du coffre'); if (!vault) throw new Error('Ouvre le coffre'); return { s, text: (await unseal(vault, s)).password } }
  const keepFire = async (conn: Conn) => store.save('secrets', { id: FIRE_SECRET, type: 'api', label: 'Compte Firebase', ...await seal(vault!, FIRE_SECRET, { password: JSON.stringify(conn) }), createdAt: google?.createdAt ?? new Date().toISOString() })
  async function token() { const { s, text } = await open(FIRE_SECRET), conn: Conn = fire?.iv === s.iv ? fire.conn : JSON.parse(text); if (conn.access && (conn.exp ?? 0) > Date.now() + 90_000) return conn.access; if (!localToken()) throw new Error('Ouvre YAK avec « lancer-yak.cmd » pour renouveler l’accès Google.'); const r = await local<{ conn: Conn }>('compte/frais', { conn }); fire = { iv: s.iv, conn: r.conn }; return r.conn.access! }
  const site = async (b: Pick<Linked, 'ref'>) => JSON.parse((await open(keySecret(b.ref))).text) as { url: string; key: string }
  const sql = async (ref: string, query: string) => rowsIn(await mcp.call('supabase', 'execute_sql', { project_id: ref, query }))
  async function read(b: Pick<Linked, 'kind' | 'ref' | 'name' | 'tech'> & { projectId: string }) {
    const id = baseId(b.kind, b.ref); setBusy(x => [...x, id]); const was = live.current.sync.find(s => s.id === id)
    try {
      let users: number | undefined; const tables = b.kind === 'supabase' ? tablesIn(await sql(b.ref, SQL_TABLES)) : b.kind === 'firebase' ? await fireTables(await token(), b.ref) : await (async () => { const k = await site(b); return siteTables(await askSite(k.url, k.key, { op: 'resume' })) })()
      if (b.kind === 'supabase') users = Number((await sql(b.ref, SQL_USERS).catch(() => []))[0]?.r) || undefined
      await store.save('sync', { id, projectId: b.projectId, at: new Date().toISOString(), base: { ...noted(was?.base, { kind: b.kind, ref: b.ref, name: b.name, ...(b.tech && { tech: b.tech }) }, tables, today()), users } }); return tables.length
    } catch (e) { if (was?.base) await store.save('sync', { ...was, error: (e as Error).message }).catch(() => {}); throw e } finally { setBusy(x => x.filter(y => y !== id)) }
  }
  return { list, busy, supa, google: !!google, locked: !vault && !demo, read, token,
    async readAll(ids?: string[]) { const l = basesOf(live.current).filter(b => !ids || ids.includes(b.projectId)), bad: string[] = []; for (const b of l) await read(b).catch(e => bad.push(`${b.name} : ${(e as Error).message}`)); return bad },
    rows: async (b: Linked, table: string) => b.kind === 'supabase' ? sql(b.ref, sqlRows(table)).catch(() => sql(b.ref, sqlRows(table, 4))) : b.kind === 'firebase' ? fireRows(await token(), b.ref, table) : await (async () => { const k = await site(b); return ((await askSite(k.url, k.key, { op: 'lire', table })).lignes ?? []) as Record<string, unknown>[] })(),
    /** Bases du compte, prêtes à relier */
    async find(kind: Found['kind']): Promise<Found[]> { return kind === 'supabase' ? supaProjects(await mcp.call('supabase', 'list_projects', {})).map(x => ({ kind, ref: x.id, name: x.name || x.id })) : (await fireProjects(await token())).map(x => ({ kind, ref: x.id, name: x.name })) },
    /** Fenêtre Google. L'application Google déjà créée pour Analytics et Drive sert aussi ici. */
    async login(client: { id: string; secret?: string } | null, w: Window | null, alive: () => boolean) {
      if (!vault) throw new Error('Ouvre d’abord le coffre'); let c = client; if (!c) { const s = own.secrets.find(x => x.id === FIRE_SECRET) ?? own.secrets.find(x => x.id === GOOGLE_SECRET); if (s) { const k = JSON.parse((await unseal(vault, s)).password) as Conn; if (k.client) c = { id: k.client, secret: k.secret } } else if (googleId()) c = { id: googleId()! } } if (!c) throw new Error('Relie d’abord ton compte Google dans Connexions : YAK réutilise la même application.')
      const r = await local<{ state: string; auth: string }>('compte/start', { kind: 'google', ...c, scopes: FIRE_SCOPES }); if (w) { w.opener = null; w.location.replace(r.auth) } let conn: Conn | undefined
      for (const end = Date.now() + 9 * 60_000; !conn;) { await new Promise(x => setTimeout(x, 1500)); if (!alive()) throw new Error('arret'); if (Date.now() > end) throw new Error('Trop long. Recommence quand tu veux.'); conn = (await local<{ conn?: Conn }>('mcp/result', { state: r.state })).conn }
      if (FIRE_SCOPES.some(x => !((conn as { scope?: string }).scope ?? '').includes(x))) throw new Error('Il manque un accès : coche toutes les cases dans la fenêtre Google.'); fire = null; await keepFire(conn)
    },
    /** Teste d'abord, garde ensuite */
    async linkSite(o: { projectId: string; name: string; url: string; key: string; tech: Base['tech'] }) { if (!vault) throw new Error('Ouvre d’abord le coffre'); const t = siteTables(await askSite(o.url, o.key, { op: 'resume' })), ref = newId(), id = keySecret(ref), at = new Date().toISOString(); await store.save('secrets', { id, type: 'api', label: `Base de données, ${o.name}`, projectId: o.projectId, ...await seal(vault, id, { password: JSON.stringify({ url: o.url, key: o.key }) }), createdAt: at }); await store.save('sync', { id: baseId('cle', ref), projectId: o.projectId, at, base: noted(undefined, { kind: 'cle', ref, name: o.name, tech: o.tech }, t, today()) }); return t.length },
    drop(b: Linked) { remove([['sync', b.id], ...(b.kind === 'cle' ? [['secrets', keySecret(b.ref)] as ['secrets', string]] : [])], 'Base détachée. Rien n’a été supprimé chez toi.'); if (b.kind === 'cle') toast('Pense à retirer le fichier YAK du site') } }
}
