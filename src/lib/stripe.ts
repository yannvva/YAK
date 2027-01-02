import type { Sales } from '../types.ts'
import { local } from './local.ts'

/*
 * Lecture des ventes Stripe avec une clé restreinte (rk_), jamais avec une clé complète.
 * La clé vient du coffre et ne part que vers api.stripe.com. Les chiffres gardés ne contiennent aucun nom ni e-mail de client.
 */
const DAY = 864e5
/** Renvoi vers une clé lue dans les fichiers d'un projet : elle ne quitte pas l'ordinateur */
export const LOCAL_KEY = /^yak-local:([\w-]{10,40}):(live|test)$/
export const isLive = (k: string) => /^(rk|sk)_live_/.test(k) || /:live$/.test(k)
export const isReadKey = (k: string) => /^rk_(live|test)_\w{8,}$/.test(k)
export class StripeError extends Error { status?: number; constructor(m: string, status?: number) { super(m); this.status = status } }
export async function stripeGet(path: string, key: string, f: typeof fetch): Promise<any> {
  const own = LOCAL_KEY.exec(key); if (own) { const x = await local<{ status: number; body: any }>('acces/stripe', { id: own[1], path }).catch(e => { throw new StripeError((e as Error).message) }); return answer(x.status, () => x.body) }
  let r: Response
  try { r = await f('https://api.stripe.com/v1' + path, { headers: { authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(25_000) }) } catch { throw new StripeError('Stripe ne répond pas. Vérifie ta connexion.') }
  return answer(r.status, () => r.json())
}
function answer(status: number, body: () => any): any {
  if (status >= 200 && status < 300) return body()
  if (status === 401) throw new StripeError('Stripe refuse la clé : elle a expiré ou a été supprimée.', 401)
  if (status === 403) throw new StripeError('Il manque un droit à la clé Stripe. Donne-lui « Lecture » sur Charges, Disputes et Balance.', 403)
  if (status === 429) throw new StripeError('Stripe demande de ralentir. Réessaie dans un instant.')
  throw new StripeError(`Stripe a répondu ${status}.`, status)
}
const get = stripeGet
const dayOf = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
/** 60 derniers jours au moins, depuis le début du mois précédent */
export async function readSales(key: string, f: typeof fetch = fetch, now = Date.now(), fromMonth = ''): Promise<Sales> {
  const n = new Date(now), back = /^\d{4}-\d{2}$/.test(fromMonth) ? new Date(+fromMonth.slice(0, 4), +fromMonth.slice(5) - 1, 1).getTime() : now, since = Math.min(Math.max(back, new Date(n.getFullYear() - 1, n.getMonth(), 1).getTime()), new Date(n.getFullYear(), n.getMonth() - 1, 1).getTime(), now - 60 * DAY), all: any[] = []
  let after = '', partial = false
  for (let i = 0; ; i++) {
    const p = await get(`/charges?limit=100&created[gte]=${Math.floor(since / 1000)}${after && '&starting_after=' + after}`, key, f)
    all.push(...p.data)
    if (!p.has_more) break
    if (i === 19) { partial = true; break }
    after = p.data[p.data.length - 1].id
  }
  const d30s = Math.floor(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 29).getTime() / 1000)
  const [dis, bal, subs, ref] = await Promise.all([get('/disputes?limit=100', key, f), get('/balance', key, f).catch(() => null), get('/subscriptions?status=active&limit=100', key, f).catch(() => null), get(`/refunds?limit=100&created[gte]=${d30s}`, key, f).catch(() => null)])
  const lost = new Map<string, number>()
  for (const x of dis.data) if (x.status === 'lost' && x.charge) lost.set(x.charge, (lost.get(x.charge) ?? 0) + x.amount)
  const good = all.filter(c => c.status === 'succeeded' && c.captured), count = new Map<string, number>()
  for (const c of good) count.set(c.currency, (count.get(c.currency) ?? 0) + 1)
  const currency = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] ?? bal?.available?.[0]?.currency ?? 'eur', mine = good.filter(c => c.currency === currency)
  const net = (c: any) => Math.max(0, c.amount - (c.amount_refunded ?? 0) - (lost.get(c.id) ?? 0)), sum = (l: any[]) => l.reduce((s, c) => s + net(c), 0), days: Record<string, number> = {}, months: Record<string, number> = {}
  for (let i = 29; i >= 0; i--) days[dayOf(new Date(n.getFullYear(), n.getMonth(), n.getDate() - i).getTime())] = 0
  const first = Object.keys(days)[0], d60 = dayOf(new Date(n.getFullYear(), n.getMonth(), n.getDate() - 59).getTime()), last: any[] = [], prev: any[] = []
  for (const c of mine) { const d = dayOf(c.created * 1000), m = d.slice(0, 7); if (new Date(+m.slice(0, 4), +m.slice(5) - 1, 1).getTime() >= since) months[m] = (months[m] ?? 0) + net(c); // jamais un mois lu à moitié
    if (d >= first) { last.push(c); days[d] = (days[d] ?? 0) + net(c) } else if (d >= d60) prev.push(c) }
  const bl = (k: string) => (bal?.[k] ?? []).filter((x: any) => x.currency === currency).reduce((s: number, x: any) => s + x.amount, 0)
  const kept = last.filter(c => net(c) > 0)
  const OPEN = ['needs_response', 'warning_needs_response']
  return {
    currency, live: isLive(key), partial, others: count.size > 1, today: days[dayOf(now)] ?? 0, d30: sum(last), n30: last.length, basket: kept.length ? Math.round(sum(kept) / kept.length) : undefined, prev30: sum(prev), days: Object.values(days), from: first, months,
    refunds30: ref ? ref.data.filter((x: any) => x.currency === currency && x.status !== 'failed' && x.status !== 'canceled').reduce((s: number, x: any) => s + x.amount, 0) : last.reduce((s, c) => s + (c.amount_refunded ?? 0), 0), failed30: all.filter(c => c.status === 'failed' && dayOf(c.created * 1000) >= first).length,
    recent: all.slice(0, 12).map(c => ({ id: c.id, amount: c.amount, refunded: c.amount_refunded ?? 0, currency: c.currency, status: c.status, at: new Date(c.created * 1000).toISOString(), what: String(c.description ?? '').replace(/\S+@\S+/g, '').slice(0, 90) })),
    disputes: dis.data.filter((x: any) => OPEN.includes(x.status)).map((x: any) => ({ id: x.id, amount: x.amount, currency: x.currency, reason: x.reason, due: x.evidence_details?.due_by ? new Date(x.evidence_details.due_by * 1000).toISOString() : null })),
    available: bal && bl('available'), pending: bal && bl('pending'), subs: subs ? subs.data.length : null, moreSubs: !!subs?.has_more,
  }
}
/** Montant Stripe dans la devise, y compris celles sans centimes */
export function cash(v: number, currency: string) {
  const o = { style: 'currency', currency: currency.toUpperCase() } as const, d = new Intl.NumberFormat('fr-FR', o).resolvedOptions().maximumFractionDigits ?? 2, x = v / 10 ** d
  return x.toLocaleString('fr-FR', { ...o, maximumFractionDigits: Number.isInteger(x) ? 0 : d })
}
export const REASON: Record<string, string> = { fraudulent: 'paiement déclaré frauduleux', product_not_received: 'produit non reçu', product_unacceptable: 'produit non conforme', duplicate: 'paiement en double', subscription_canceled: 'abonnement annulé', unrecognized: 'paiement non reconnu', credit_not_processed: 'remboursement non reçu', general: 'motif général' }
