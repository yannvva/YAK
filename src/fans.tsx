import { useApp } from './ctx'
import { unseal } from './lib/vault'
import { local, localToken } from './lib/local'
import { today } from './lib/logic'
import { parseFans, reading } from './lib/fans'
import type { Account } from './lib/social'
import { profileUrl, type Item } from './types'

export const IG = (i: Pick<Item, 'id'>) => 'cx-ig-' + i.id, urlOf = (a: Account) => a.item?.url || profileUrl(a)
/** Lecture automatique : accès officiel Instagram, sinon la page publique quand le réseau l'autorise */
export function useFans() {
  const { data, vault, store, demo } = useApp()
  async function one(a: Account): Promise<number | null> {
    const i = a.item!, s = data.secrets.find(x => x.id === IG(i))
    if (s && vault) { const t = (await unseal(vault, s)).password, u = 'https://graph.instagram.com/me?fields=username,followers_count', j = await fetch(u, { headers: { authorization: 'Bearer ' + t }, signal: AbortSignal.timeout(15_000) }).then(async r => { if (!r.ok) throw new Error(r.status === 400 || r.status === 401 ? 'expired' : String(r.status)); return r.json() }).catch(e => { if ((e as Error).message === 'expired') throw new Error('Accès Instagram expiré, relie-le de nouveau'); return local<any>('api', { url: u, token: t }) }); return typeof j.followers_count === 'number' ? j.followers_count : null }
    const u = urlOf(a); if (!u || !localToken()) return null; const r = await local<{ no?: boolean; text?: string }>('abonnes', { url: u }), f = r.text ? parseFans(r.text) : null; return f?.n ?? null
  }
  return { ig: (i: Item) => data.secrets.some(x => x.id === IG(i)), one, async run(l: Account[], each: (id: string, x: { n?: number; why?: string }) => void) { if (demo) return; for (const a of l) try { const n = await one(a); if (n === null) each(a.id, { why: 'hand' }); else { await store.patch('items', a.item!.id, reading(a.item!, n, today())); each(a.id, { n }) } } catch (e) { each(a.id, { why: (e as Error).message }) } } }
}
