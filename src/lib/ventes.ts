import type { Money } from '../types.ts'
import { monthRange } from './logic.ts'
import { fold } from './quick.ts'
import { isLive, stripeGet, StripeError } from './stripe.ts'

/** Un paiement Stripe avec ce qui a vraiment été vendu. Montants en centimes d'euro, remboursements déduits. */
export type Pay = { id: string; date: string; title: string; items: { t: string; q: number; amount: number }[]; who?: string; ref?: string; amount: number; refunded: number; fee?: number; vat?: number; /** autre devise, sans montant en euros connu */ foreign?: string }
export type Pays = { list: Pay[]; partial: boolean; live: boolean; /** droits qui manquent à la clé, en clair */ missing: string[] }
const local = (s: number) => { const d = new Date(s * 1000); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }, id = (x: any): string | undefined => typeof x === 'string' ? x : x?.id
/** Textes automatiques de Stripe, sans intérêt pour un comptable */
const EMPTY = /^(subscription (creation|update|cycle)|payment for invoice.*|charge for .*|payment|paiement|vente|invoice [\w-]+|\s*)$/i
/** « 1 × Cours de guitare (at €12.00 / month) » → « Cours de guitare » */
export const cleanTitle = (s?: string | null) => { const t = String(s ?? '').replace(/\S+@\S+/g, '').replace(/^\s*\d+\s*[×x]\s*/, '').replace(/\s*\((at|à)\s[^)]*\)\s*$/i, '').replace(/^(remaining|unused) time on (.*?)( after .*)?$/i, (_, a, b) => `${b}, ${/un/i.test(a) ? 'avoir au prorata' : 'complément au prorata'}`).replace(/^(trial period for|free trial for)\s+/i, 'Essai : ').replace(/\s+/g, ' ').trim(); return EMPTY.test(t) ? '' : t.slice(0, 200) }
const titleOf = (l: Pay['items']) => l.length ? l.slice(0, 3).map(x => x.q > 1 ? `${x.t} × ${x.q}` : x.t).join(', ') + (l.length > 3 ? ` et ${l.length - 3} autre${l.length > 4 ? 's' : ''}` : '') : ''

/** Paiements réussis entre deux jours, bornes comprises, avec leurs vrais intitulés */
export async function readPays(key: string, from: string, to: string, f: typeof fetch = fetch, max = 2000): Promise<Pays> {
  const a = Math.floor(new Date(from + 'T00:00').getTime() / 1000), z = Math.floor(new Date(to + 'T23:59:59').getTime() / 1000), missing: string[] = []
  const all = async (path: string, q: string, cap = max) => { const out: any[] = []; let after = ''; for (;;) { const p = await stripeGet(`${path}?limit=100${q}${after && '&starting_after=' + after}`, key, f); out.push(...p.data); if (!p.has_more || !p.data.length) return { data: out, cut: false }; if (out.length >= cap) return { data: out, cut: true }; after = p.data.at(-1).id } }
  const soft = async (what: string, path: string, q: string) => { try { return (await all(path, q)).data } catch (e) { if (e instanceof StripeError && e.status === 403) missing.push(what); else if (!(e instanceof StripeError) || e.status !== 400 && e.status !== 404) throw e; return [] } }
  const span = `&created[gte]=${a}&created[lte]=${z}`, wide = `&created[gte]=${a - 3 * 86400}&created[lte]=${z}`
  // Les frais demandent un droit de plus : sans lui, on relit sans les frais
  let charges; try { charges = await all('/charges', `${span}&expand[]=data.balance_transaction`) } catch (e) { if (!(e instanceof StripeError) || e.status !== 403) throw e; missing.push('Balance transactions'); charges = await all('/charges', span) }
  const [sessions, invoices, links, disputes] = await Promise.all([soft('Checkout Sessions', '/checkout/sessions', `${wide}&status=complete&expand[]=data.line_items`), soft('Invoices', '/invoices', `&created[gte]=${a - 40 * 86400}&created[lte]=${z}&status=paid`), soft('Invoices', '/invoice_payments', `&created[gte]=${a - 40 * 86400}&created[lte]=${z}&status=paid`), soft('Disputes', '/disputes', `&created[gte]=${a}`)])
  const byPi = new Map<string, any>(), byInv = new Map<string, any>(invoices.map(x => [x.id, x])), invOf = new Map<string, any>(), lost = new Map<string, number>()
  for (const s of sessions) if (id(s.payment_intent)) byPi.set(id(s.payment_intent)!, s)
  for (const x of invoices) for (const k of [id(x.charge), id(x.payment_intent)]) if (k) invOf.set(k, x)
  for (const l of links) { const x = byInv.get(id(l.invoice)!); if (x) for (const k of [id(l.payment?.payment_intent), id(l.payment?.charge)]) if (k) invOf.set(k, x) }
  for (const d of disputes) if (d.status === 'lost' && id(d.charge)) lost.set(id(d.charge)!, (lost.get(id(d.charge)!) ?? 0) + d.amount)
  const live = isLive(key), list = charges.data.filter(c => c.status === 'succeeded' && c.captured !== false).map((c): Pay => {
    const pi = id(c.payment_intent), inv = (pi && invOf.get(pi)) || invOf.get(c.id) || (id(c.invoice) && byInv.get(id(c.invoice)!)), ses = pi && byPi.get(pi), bt = typeof c.balance_transaction === 'object' && c.balance_transaction || undefined
    const items = ((ses?.line_items?.data ?? inv?.lines?.data ?? []) as any[]).map(l => ({ t: cleanTitle(l.description ?? l.price?.product?.name), q: l.quantity ?? 1, amount: l.amount_total ?? l.amount ?? 0 })).filter(x => x.t), rate = c.currency === 'eur' ? 1 : bt?.currency === 'eur' && c.amount ? bt.amount / c.amount : 0
    const total = ses?.amount_total ?? inv?.total ?? 0, tax = ses?.total_details?.amount_tax ?? inv?.tax ?? (inv?.total_taxes ?? inv?.total_tax_amounts)?.reduce((s: number, x: any) => s + (x.amount ?? 0), 0) ?? 0, pc = tax > 0 && total > tax ? Math.round(tax / (total - tax) * 1000) / 10 : undefined, back = (c.amount_refunded ?? 0) + (lost.get(c.id) ?? 0), order = c.metadata?.order_id ?? c.metadata?.order_number ?? c.metadata?.order
    const who = inv?.customer_name ?? ses?.customer_details?.name ?? c.billing_details?.name
    return { id: c.id, date: local(c.created), title: titleOf(items) || cleanTitle(c.description) || (order ? `Commande ${String(order).replace(/^#/, '').slice(0, 40)}` : '') || (inv?.subscription || inv?.parent?.subscription_details ? 'Abonnement' : 'Vente en ligne'), items: items.map(x => ({ ...x, amount: Math.round(x.amount * rate) })), who: who ? String(who).slice(0, 120) : undefined, ref: inv?.number ?? undefined, amount: Math.round(Math.max(0, c.amount - back) * rate), refunded: Math.round(back * rate), fee: bt?.currency === 'eur' ? bt.fee : undefined, vat: pc !== undefined && pc <= 30 ? pc : undefined, ...(!rate && { foreign: c.currency }) }
  })
  return { list, partial: charges.cut, live, missing: [...new Set(missing)] }
}
export const PAY_ID = 'stripe-ch-'
/** Un paiement devient un revenu, sans jamais pouvoir entrer deux fois */
export const payMoney = (p: Pay, projectId: string, at: string): Money => ({ id: PAY_ID + p.id, label: p.title, projectId, kind: 'income', amount: p.amount, date: p.date, repeat: 'none', ...(p.who && { who: p.who }), ...(p.ref && { ref: p.ref }), ...(p.vat !== undefined && { vat: p.vat }), createdAt: at })
const hash = (s: string) => { let h = 5381; for (const c of s) h = h * 33 ^ c.charCodeAt(0); return (h >>> 0).toString(36) }
/** Une ligne par produit, par taux de TVA et par mois, plus une ligne de frais. Le panier est réparti selon le prix de chaque article. */
export function byProduct(l: Pay[], pid: string, today: string, at: string): Money[] {
  const sum = new Map<string, { t: string; m: string; n: number; amount: number; vat?: number }>(), fees = new Map<string, number>(), day = (m: string) => m === today.slice(0, 7) ? today : monthRange(m)[1]
  for (const p of l) {
    const m = p.date.slice(0, 7); if (p.fee) fees.set(m, (fees.get(m) ?? 0) + p.fee); if (p.foreign || p.amount <= 0) continue
    const it = p.items.filter(x => x.amount > 0), tot = it.reduce((s, x) => s + x.amount, 0), parts = tot > 0 ? it : [{ t: p.items[0]?.t ?? p.title, q: 1, amount: 1 }]; let left = p.amount
    parts.forEach((x, i) => { const v = i === parts.length - 1 ? left : Math.round(p.amount * x.amount / (tot || 1)); left -= v; const k = `${m}|${fold(x.t)}|${p.vat ?? ''}`, o = sum.get(k) ?? { t: x.t, m, n: 0, amount: 0, vat: p.vat }; o.n += x.q; o.amount += v; sum.set(k, o) })
  }
  return [...[...sum.entries()].filter(([, o]) => o.amount > 0).map(([k, o]): Money => ({ id: `stripe-${pid}-p${hash(k)}-${o.m}`, label: o.n > 1 ? `${o.t}, ${o.n} ventes` : o.t, projectId: pid, kind: 'income', amount: o.amount, date: day(o.m), repeat: 'none', who: 'Clients Stripe', ...(o.vat !== undefined && { vat: o.vat }), createdAt: at })), ...[...fees].filter(x => x[1] > 0).map(([m, v]): Money => ({ id: `stripe-${pid}-f-${m}`, label: 'Frais Stripe', projectId: pid, kind: 'expense', cat: 'Banque', who: 'Stripe', amount: v, date: day(m), repeat: 'none', createdAt: at }))]
}
/** Lignes automatiques à écrire et à retirer pour les mois relus en entier */
export function bookPlan(money: Money[], want: Money[], pid: string, months: string[]) {
  const ids = new Set(want.map(x => x.id)), auto = money.filter(m => m.id.startsWith(`stripe-${pid}-`) && months.includes(m.id.slice(-7))), old = new Map(auto.map(m => [m.id, m]))
  return { put: want.filter(x => { const o = old.get(x.id); return !o || o.amount !== x.amount || o.label !== x.label || o.date !== x.date }).map(x => ({ ...old.get(x.id), ...x, createdAt: old.get(x.id)?.createdAt ?? x.createdAt })), drop: auto.filter(m => !ids.has(m.id)).map(m => m.id) }
}
