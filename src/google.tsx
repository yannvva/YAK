import { LANCER } from './lib/poste'
import { useEffect } from 'react'
import { useApp } from './ctx'
import { GOOGLE_ALL, GOOGLE_SECRET, googleToken, setKeeper } from './lib/google'
import { local, localToken } from './lib/local'
import { plain, type Get } from './lib/hub'
import { seal, unseal } from './lib/vault'
import type { Conn } from './lib/mcp'

type GConn = Conn & { scope?: string }
let cached: { iv: string; conn: GConn } | null = null, going: Promise<string> | null = null
/** Donne un accès Google frais à toutes les pages, sans rouvrir de fenêtre */
export function GoogleKeeper() {
  const { own, vault } = useApp(), s = own.secrets.find(x => x.id === GOOGLE_SECRET)
  useEffect(() => {
    if (!s) { cached = null; setKeeper(null); return }
    setKeeper(async () => {
      if (!vault) throw new Error('Ouvre le coffre : ton accès Google y est rangé.'); if (cached?.iv === s.iv && cached.conn.access && (cached.conn.exp ?? 0) > Date.now() + 90_000) return cached.conn.access
      return going ??= (async () => { const conn: GConn = JSON.parse((await unseal(vault, s)).password); if (conn.access && (conn.exp ?? 0) > Date.now() + 90_000) { cached = { iv: s.iv, conn }; return conn.access } if (!localToken()) throw new Error('Ouvre YAK avec « ' + LANCER + ' » : c’est lui qui garde ta connexion Google.'); const r = await local<{ conn: GConn }>('compte/frais', { conn }); cached = { iv: s.iv, conn: r.conn }; return r.conn.access! })().finally(() => { going = null })
    })
    return () => setKeeper(null)
  }, [s?.iv, vault])
  return null
}
export function useGoogle() {
  const { own, vault, store, remove } = useApp(), linked = own.secrets.some(s => s.id === GOOGLE_SECRET)
  return { linked,
    /** Lit une API Google avec l'accès du moment */
    async read<T>(name: string, f: (token: string, get: Get) => Promise<T>): Promise<T> { const t = await (store.google ?? googleToken)(GOOGLE_ALL); try { return await f(t, plain(name)) } catch (e) { const m = (e as Error).message; if (m === 'expired') cached = null; throw new Error(m === 'bloque' ? `${name} ne répond pas. Vérifie ta connexion Internet.` : m === 'expired' ? 'L’accès Google a expiré. Reconnecte-toi.' : m) } },
    /** Fenêtre Google, puis accès durable rangé dans le coffre */
    async connect(c: { id: string; secret?: string }, w: Window | null, alive: () => boolean): Promise<string[]> {
      if (!vault) throw new Error('Ouvre d’abord le coffre'); const r = await local<{ state: string; auth: string }>('compte/start', { kind: 'google', ...c, scopes: GOOGLE_ALL }); if (w) { w.opener = null; w.location.replace(r.auth) } let conn: GConn | undefined
      for (const end = Date.now() + 9 * 60_000; !conn;) { await new Promise(x => setTimeout(x, 1500)); if (!alive()) throw new Error('arret'); if (Date.now() > end) throw new Error('Trop long. Recommence quand tu veux.'); conn = (await local<{ conn?: GConn }>('mcp/result', { state: r.state })).conn }
      await store.save('secrets', { id: GOOGLE_SECRET, type: 'api', label: 'Compte Google', ...await seal(vault, GOOGLE_SECRET, { password: JSON.stringify(conn) }), createdAt: new Date().toISOString() }); return GOOGLE_ALL.filter(x => !conn!.scope?.includes(x))
    },
    drop() { cached = null; remove([['secrets', GOOGLE_SECRET]], 'Google déconnecté') } }
}
