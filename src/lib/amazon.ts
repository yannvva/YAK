import type { Item } from '../types.ts'
import { fold } from './quick.ts'

/** Pour une unité, en centimes. Le prix est TTC, le coût et les frais sont hors taxe ; tva vaut 0 en franchise. */
export function unit(i: Item) {
  if (!i.price) return null
  const ht = i.price / (1 + (i.vat ?? 20) / 100), ref = i.price * (i.rate ?? 15) / 100, fees = ref + (i.fee ?? 0), spent = (i.cost ?? 0) + (i.ship ?? 0), net = ht - fees - spent
  return { ht: Math.round(ht), fees: Math.round(fees), net: Math.round(net), margin: Math.round(net / ht * 100), roi: spent ? Math.round(net / spent * 100) : null, known: i.cost !== undefined && i.fee !== undefined }
}
/** Rythme des 30 derniers jours et jours de stock restants, stock en route compris à part */
export function cover(i: Item) {
  const day = (i.sold ?? 0) / 30, stock = i.stock ?? 0
  return { day, days: day > 0 ? Math.floor(stock / day) : null, all: day > 0 ? Math.floor((stock + (i.way ?? 0)) / day) : null }
}
/** Ce qu'une étape d'achat ajoute au produit : rien, en route, ou en stock */
const PLACE: Record<string, 'way' | 'stock' | undefined> = { route: 'way', recu: 'way', envoi: 'way', clos: 'stock' }
/** Changer d'étape retire l'effet de l'ancienne avant d'ajouter la nouvelle : aller et revenir ne fausse jamais le stock */
export function buyMove(was: Item | null, now: Item | null, items: Item[]): { id: string; part: Partial<Item> }[] {
  const out = new Map<string, { way: number; stock: number }>(), at = (b: Item | null) => b && PLACE[b.state] ? offerOf(b, items) : undefined, a = at(was), c = at(now), place = (o: Item) => { if (!out.has(o.id)) out.set(o.id, { way: o.way ?? 0, stock: o.stock ?? 0 }); return out.get(o.id)! }
  if (a && c && a.id === c.id && PLACE[was!.state] === PLACE[now!.state] && was!.qty === now!.qty) return []
  // Une commande déjà arrivée puis effacée de la liste ne retire rien : les unités sont bien chez Amazon
  if (a && was!.qty && (now || PLACE[was!.state] === 'way')) { const v = place(a), k = PLACE[was!.state]!; v[k] = Math.max(0, v[k] - was!.qty) }
  if (c && now!.qty) place(c)[PLACE[now!.state]!] += now!.qty
  return [...out].map(([id, part]) => ({ id, part }))
}
/** Produit concerné par un achat : par ASIN, sinon par référence, sinon par nom identique */
export function offerOf(b: Item, items: Item[]): Item | undefined {
  const l = items.filter(i => i.type === 'offre' && i.projectId === b.projectId), one = (x: Item[]) => x.length === 1 ? x[0] : undefined
  if (b.asin) return l.find(i => i.asin === b.asin && (!b.sku || i.sku === b.sku)) ?? one(l.filter(i => i.asin === b.asin))
  return b.sku ? one(l.filter(i => i.sku === b.sku)) : b.title ? one(l.filter(i => i.title && fold(i.title) === fold(b.title))) : undefined
}
/** Unités commandées chez le fournisseur et pas encore parties */
export const ordered = (o: Item, items: Item[]) => items.reduce((n, b) => n + (b.type === 'achat' && b.state === 'commande' && offerOf(b, items)?.id === o.id ? b.qty ?? 0 : 0), 0)
/** Achat prérempli pour un produit */
export const buyDraft = (o: Item, items: Item[], start: string, end: string) => { const qty = reorder(o, items) || undefined; return { projectId: o.projectId, asin: o.asin, sku: o.sku, title: o.title, client: o.client, brand: o.brand, qty, amount: qty && o.cost ? o.cost * qty : undefined, start, end } }
export const LEAD = 30
/** Quantité à recommander pour tenir le délai fournisseur plus 30 jours ; 0 si le stock suffit */
export function reorder(i: Item, items: Item[] = []) {
  i = { ...i, way: (i.way ?? 0) + ordered(i, items) }; const c = cover(i), lead = i.lead ?? LEAD
  if (i.state !== 'vente' || c.all === null || c.all > lead + 7) return 0
  return Math.max(0, Math.ceil(c.day * (lead + 30) - (i.stock ?? 0) - (i.way ?? 0)))
}
export type Flag = { level: 'urgent' | 'soon' | 'info'; key: string; text: string }
export function flags(i: Item, items: Item[] = []): Flag[] {
  if (i.type !== 'offre' || i.state !== 'vente') return []
  const out: Flag[] = [], u = unit(i), c = cover(i), n = reorder(i, items)
  if (i.stock === 0 && !i.way) out.push({ level: 'urgent', key: 'ar', text: `Rupture sur Amazon : ${i.title}${ordered(i, items) ? ', réassort commandé' : ''}` })
  else if (n) out.push({ level: c.all! < (i.lead ?? LEAD) / 2 ? 'urgent' : 'soon', key: 'ao', text: `Recommander ${n} ${i.title} : ${c.all} jours de stock` })
  if (u?.known && u.net <= 0) out.push({ level: 'urgent', key: 'am', text: `Vendu à perte : ${i.title}` })
  if (i.box !== undefined && i.box < 50) out.push({ level: 'soon', key: 'ab', text: `Offre en vedette perdue : ${i.title} (${i.box} %)` })
  if ((i.stock ?? 0) > 0 && (c.days === null && i.sold === 0 || (c.days ?? 0) > 180)) out.push({ level: 'info', key: 'ad', text: `Stock dormant : ${i.title}` })
  return out
}
export function amazonTotals(l: Item[]) {
  const on = l.filter(i => i.type === 'offre' && i.state === 'vente')
  return on.reduce((t, i) => { const u = unit(i), n = i.sold ?? 0; return { units: t.units + n, sales: t.sales + n * (i.price ?? 0), profit: t.profit + (u?.known ? n * u.net : 0), stock: t.stock + ((i.stock ?? 0) + (i.way ?? 0)) * ((i.cost ?? 0) + (i.ship ?? 0)), partial: t.partial || !!n && !u?.known } }, { units: 0, sales: 0, profit: 0, stock: 0, partial: false })
}
export const asinOf = (s: string) => s.trim().match(/(?:^|\/(?:dp|gp\/product|product)\/)([A-Z0-9]{10})(?:$|[/?])/i)?.[1].toUpperCase()
export const productUrl = (asin: string) => `https://www.amazon.fr/dp/${asin}`

/** Découpe un fichier CSV ou à tabulations, guillemets compris */
export function table(text: string): string[][] {
  const t = text.replace(/^\ufeff/, ''), first = t.slice(0, t.search(/[\r\n]|$/)), sep = ['\t', ';', ','].sort((a, b) => first.split(b).length - first.split(a).length)[0], rows: string[][] = []
  let row: string[] = [], cell = '', q = false
  for (let i = 0; i < t.length; i++) { const c = t[i]; if (q) { if (c === '"') { if (t[i + 1] === '"') { cell += '"'; i++ } else q = false } else cell += c } else if (c === '"' && !cell) q = true; else if (c === sep) { row.push(cell); cell = '' } else if (c === '\n') { row.push(cell.replace(/\r$/, '')); rows.push(row); row = []; cell = '' } else cell += c }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.filter(r => r.some(x => x.trim()))
}
/** « 1 234,56 € », « €1,234.56 » ou « 1.234 » : le dernier séparateur suivi de une ou deux décimales marque les décimales */
export function num(s: string | undefined): number | undefined {
  let t = (s ?? '').replace(/[^\d.,-]/g, ''); if (!/\d/.test(t)) return
  const m = t.match(/[.,](\d{1,2})$/), dec = m ? m[1] : ''; t = (m ? t.slice(0, -m[0].length) : t).replace(/[.,]/g, '')
  const n = Number(t + (dec ? '.' + dec : '')); return Number.isFinite(n) ? n : undefined
}
type Col = 'asin' | 'sku' | 'title' | 'price' | 'sold' | 'box' | 'stock' | 'way' | 'fee'
const COLS: Record<Col, RegExp> = {
  asin: /^asin$|asin.*(enfant|child)|^\(?(child|enfant)\)? ?asin/, sku: /^(seller-?)?sku$|sku (du )?vendeur|^ugs$/, title: /^(titre|title|product-?name|nom du produit|item-?name)$/, price: /^(your-?price|price|prix|votre prix)$/,
  sold: /^(units ordered|unites commandees|unites vendues)$/, box: /(featured offer|buy box|offre en vedette|offres en vedette|boite d.achat).*(percent|pourcent|%)|(percent|pourcent).*(featured offer|buy box|vedette|boite d.achat)/, stock: /^(afn-fulfillable-quantity|available|disponible|quantite disponible|quantity available|fulfillable-quantity)$/, way: /^afn-inbound-(working|shipped|receiving)-quantity$|^inbound-(working|shipped|received)$|^inbound-quantity$/, fee: /^expected-fulfillment-fee-per-unit$/,
}
export type Line = Partial<Record<Exclude<Col, 'asin' | 'sku' | 'title'>, number>> & { asin?: string; sku?: string; title?: string }
/** Lit un rapport Seller Central (activité par ASIN, inventaire FBA, prix FBA), en français ou en anglais */
export function readReport(text: string): { lines: Line[]; cols: Col[] } | null {
  const rows = table(text), h = rows[0]?.map(x => fold(x).replace(/\s+/g, ' ').trim()); if (!h || rows.length < 2) return null
  const at = (Object.keys(COLS) as Col[]).map(k => [k, h.flatMap((x, i) => COLS[k].test(x) ? [i] : [])] as const).filter(x => x[1].length), get = (k: Col) => at.find(x => x[0] === k)?.[1] ?? []
  if (!get('asin').length && !get('sku').length) return null
  const lines = rows.slice(1).flatMap((r): Line[] => {
    const s = (k: Col) => r[get(k)[0]]?.trim() || undefined, asin = s('asin')?.toUpperCase(), o: Line = { asin: asin && /^[A-Z0-9]{10}$/.test(asin) ? asin : undefined, sku: s('sku'), title: s('title')?.slice(0, 200) }
    if (!o.asin && !o.sku) return []
    for (const k of ['price', 'fee'] as const) { const n = num(s(k)); if (n !== undefined) o[k] = Math.round(n * 100) }
    for (const k of ['sold', 'stock', 'box'] as const) { const n = num(s(k)); if (n !== undefined) o[k] = Math.round(n) }
    if (get('way').length) o.way = get('way').reduce((n, i) => n + (num(r[i]) ?? 0), 0)
    return [o]
  })
  // Plusieurs lignes pour le même article : les quantités s'ajoutent
  const by = new Map<string, Line>(); for (const l of lines) { const k = l.sku ?? l.asin!, o = by.get(k); if (!o) by.set(k, l); else for (const c of ['sold', 'stock', 'way'] as const) if (l[c] !== undefined) o[c] = (o[c] ?? 0) + l[c]! }
  return lines.length ? { lines: [...by.values()], cols: at.map(x => x[0]) } : null
}
/** Rapproche le rapport des fiches existantes, par référence puis par ASIN */
export function merge(lines: Line[], items: Item[]) {
  const mine = items.filter(i => i.type === 'offre')
  return lines.map(l => { const same = mine.filter(i => l.asin && i.asin === l.asin), old = mine.find(i => l.sku && i.sku === l.sku) ?? (same.length === 1 && (!l.sku || !same[0].sku) ? same[0] : undefined), part = Object.fromEntries(Object.entries(l).filter(([k, v]) => v !== undefined && k !== 'title' && (old as any)?.[k] !== v)); return { l, old, part } })
}
