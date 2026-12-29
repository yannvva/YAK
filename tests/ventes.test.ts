import test from 'node:test'
import assert from 'node:assert/strict'
import { bookPlan, byProduct, cleanTitle, payMoney, readPays } from '../src/lib/ventes.ts'

const at = (d: string) => Math.floor(new Date(d + 'T12:00').getTime() / 1000), bt = (amount: number, fee: number) => ({ currency: 'eur', amount, fee })
const DATA: Record<string, any[]> = {
  '/charges': [{ id: 'ch1', status: 'succeeded', captured: true, currency: 'eur', amount: 6000, amount_refunded: 1000, created: at('2026-12-10'), payment_intent: 'pi1', balance_transaction: bt(6000, 115), billing_details: { name: 'Léa Exemple' } }, { id: 'ch2', status: 'succeeded', captured: true, currency: 'eur', amount: 1200, created: at('2026-12-11'), payment_intent: 'pi2', description: 'Subscription creation', balance_transaction: bt(1200, 43) }, { id: 'ch3', status: 'succeeded', captured: true, currency: 'usd', amount: 1000, created: at('2026-12-12'), balance_transaction: { currency: 'eur', amount: 900, fee: 30 }, metadata: { order_id: '#1042' } }, { id: 'ch4', status: 'failed', currency: 'eur', amount: 500, created: at('2026-12-12') }, { id: 'ch5', status: 'succeeded', captured: true, currency: 'eur', amount: 2000, created: at('2026-12-13'), description: 'Atelier du samedi', balance_transaction: bt(2000, 55) }],
  '/checkout/sessions': [{ payment_intent: 'pi1', amount_total: 6000, total_details: { amount_tax: 1000 }, customer_details: { name: 'Léa Exemple' }, line_items: { data: [{ description: 'Kit ours brun', quantity: 2, amount_total: 4000 }, { description: 'Housse', quantity: 1, amount_total: 2000 }] } }],
  '/invoices': [{ id: 'in1', number: 'F-7', customer_name: 'École exemple', total: 1200, total_taxes: [{ amount: 200 }], lines: { data: [{ description: '1 × Cours de guitare (at €12.00 / month)', quantity: 1, amount: 1200 }] } }],
  '/invoice_payments': [{ invoice: 'in1', payment: { type: 'payment_intent', payment_intent: 'pi2' } }], '/disputes': [{ status: 'lost', charge: 'ch5', amount: 500 }],
}
const fake = (deny: string[] = [], calls: string[] = []) => (async (u: string) => { const x = new URL(u), p = x.pathname.replace('/v1', ''); calls.push(p + x.search); if (deny.some(d => (p + x.search).includes(d))) return new Response('{}', { status: 403 }); return Response.json({ data: (DATA[p] ?? []).map(o => p === "/charges" && !x.search.includes("expand") ? { ...o, balance_transaction: "txn_1" } : o), has_more: false }) }) as typeof fetch

test('Stripe : vrais intitulés, client, facture, TVA, frais, remboursements et litiges perdus', async () => {
  const r = await readPays('rk_live_x', '2026-12-01', '2026-12-31', fake()); assert.equal(r.missing.length, 0)
  assert.deepEqual(r.list.map(x => [x.title, x.who, x.ref, x.amount, x.refunded, x.fee, x.vat]), [['Kit ours brun × 2, Housse', 'Léa Exemple', undefined, 5000, 1000, 115, 20], ['Cours de guitare', 'École exemple', 'F-7', 1200, 0, 43, 20], ['Commande 1042', undefined, undefined, 900, 0, 30, undefined], ['Atelier du samedi', undefined, undefined, 1500, 500, 55, undefined]])
  const m = payMoney(r.list[0], 'bp', 'x'); assert.deepEqual([m.id, m.kind, m.amount, m.vat, m.label], ['stripe-ch-ch1', 'income', 5000, 20, 'Kit ours brun × 2, Housse'])
})
test('Stripe : une clé avec moins de droits lit quand même, et dit ce qui manque', async () => {
  const r = await readPays('rk_live_x', '2026-12-01', '2026-12-31', fake(['balance_transaction', '/checkout', '/invoice'])); assert.deepEqual(r.missing.sort(), ['Balance transactions', 'Checkout Sessions', 'Invoices']); assert.equal(r.list[0].title, 'Vente en ligne'); assert.equal(r.list[0].fee, undefined); assert.equal(r.list[2].foreign, 'usd')
  await assert.rejects(readPays('rk_live_x', '2026-12-01', '2026-12-31', fake(['/charges'])), /droit/)
})
test('Stripe : une ligne par produit et par mois, au centime près, sans doublon', async () => {
  const { list } = await readPays('rk_live_x', '2026-12-01', '2026-12-31', fake()), l = byProduct(list, 'bp', '2026-12-29', 'x')
  assert.deepEqual(l.map(x => [x.label, x.kind, x.amount, x.date]), [['Kit ours brun, 2 ventes', 'income', 3333, '2026-12-29'], ['Housse', 'income', 1667, '2026-12-29'], ['Cours de guitare', 'income', 1200, '2026-12-29'], ['Commande 1042', 'income', 900, '2026-12-29'], ['Atelier du samedi', 'income', 1500, '2026-12-29'], ['Frais Stripe', 'expense', 243, '2026-12-29']])
  assert.equal(new Set(l.map(x => x.id)).size, l.length); assert.deepEqual(bookPlan(l, l, 'bp', ['2026-12']), { put: [], drop: [] })
  // l'ancienne ligne « Ventes Stripe » du mois laisse la place, celle d'un mois non relu reste
  const old = [{ id: 'stripe-bp-2026-12' }, { id: 'stripe-bp-2026-10' }] as any; assert.deepEqual(bookPlan(old, l, 'bp', ['2026-12']).drop, ['stripe-bp-2026-12'])
})
test('Stripe : textes automatiques nettoyés', () => { assert.deepEqual(['Subscription update', '2 × Pack (at €5.00 / year)', 'Unused time on Pro after 03 Dec 2026', 'Payment for Invoice', 'a@b.fr commande spéciale'].map(cleanTitle), ['', 'Pack', 'Pro, avoir au prorata', '', 'commande spéciale']) })
