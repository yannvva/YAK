import type { Company, Contact, Data, Item, Money, PieceLine } from '../types.ts'
import { addDays } from './logic.ts'

/** Devis, factures et avoirs. Les montants sont en centimes, hors taxe, ligne par ligne. */
export type PieceKind = 'devis' | 'facture' | 'avoir'
export const PK: Record<PieceKind, { one: string; many: string; letter: string }> = { devis: { one: 'Devis', many: 'Devis', letter: 'D' }, facture: { one: 'Facture', many: 'Factures', letter: 'F' }, avoir: { one: 'Avoir', many: 'Avoirs', letter: 'A' } }
export const REGIMES: Record<string, [string, string]> = { '': ['TVA normale', ''], franchise: ['Franchise de TVA', 'TVA non applicable, article 293 B du CGI'], auto: ['Autoliquidation (sous-traitance BTP)', 'Autoliquidation, article 283-2 nonies du CGI'] }
export const OPS: Record<string, string> = { services: 'Prestation de services', biens: 'Livraison de biens', mixte: 'Livraison de biens et prestation de services' }
export const LATE = 'En cas de retard de paiement : pénalités au taux de trois fois l’intérêt légal, et indemnité forfaitaire de 40 € pour frais de recouvrement. Pas d’escompte pour paiement anticipé.'
export const kindOf = (i: Pick<Item, 'pk'>): PieceKind => i.pk ?? 'devis'
export const lineHt = (l: PieceLine) => Math.round(l.q * l.p)
/** Total par taux, arrondi une seule fois par taux */
export function pieceTotals(i: Pick<Item, 'lines' | 'regime'>) {
  const by = new Map<number, number>(); for (const l of i.lines ?? []) { const v = i.regime ? 0 : l.v; by.set(v, (by.get(v) ?? 0) + lineHt(l)) }
  const rates = [...by].sort((a, b) => b[0] - a[0]).map(([v, ht]) => ({ v, ht, tax: Math.round(ht * v / 100) })), ht = rates.reduce((n, x) => n + x.ht, 0), tax = rates.reduce((n, x) => n + x.tax, 0)
  return { rates, ht, tax, ttc: ht + tax }
}
/** Numéro suivant, sans trou, par société, par type et par année : F-2026-004. Les factures déjà notées dans Argent comptent aussi. */
export function nextNumber(d: Pick<Data, 'items' | 'money' | 'projects'>, k: PieceKind, year: string, projectId?: string) {
  const co = (id?: string) => d.projects.find(p => p.id === id)?.companyId ?? '', me = co(projectId), mine = (x: { projectId?: string }) => co(x.projectId) === me
  const re = new RegExp(`^${PK[k].letter}-${year}-(\\d+)$`), n = [...d.items.filter(i => i.type === 'piece' && !i.got && mine(i)).map(i => i.ref), ...d.money.filter(mine).map(m => m.ref)].flatMap(r => { const m = r?.match(re); return m ? [+m[1]] : [] })
  return `${PK[k].letter}-${year}-${String(Math.max(0, ...n) + 1).padStart(3, '0')}`
}
/** Ce qui manque avant l'envoi */
export function pieceGaps(i: Item, c?: Company): string[] {
  const inv = kindOf(i) !== 'devis'
  return [!i.client?.trim() && 'le nom du client', !i.lines?.length && 'au moins une ligne', i.lines?.some(l => !l.t.trim()) && 'le libellé de chaque ligne', inv && !i.address?.trim() && 'l’adresse du client', !c && 'ta société : relie-la au dossier', c && inv && !c.address && 'l’adresse de ta société', c && inv && !(c.siret || c.siren) && 'le SIRET de ta société', c && inv && !i.regime && !c.tva && 'ton numéro de TVA'].filter((x): x is string => !!x)
}
/** Facture émise : la ligne correspondante dans Argent, en attente de paiement */
export function moneyOf(i: Item, at: string): Money {
  const t = pieceTotals(i), av = kindOf(i) === 'avoir'
  return { id: 'pc-' + i.id, label: `${PK[kindOf(i)].one} ${i.ref}${i.title ? `, ${i.title}` : ''}`, projectId: i.projectId, kind: av ? 'expense' : 'income', amount: Math.abs(t.ttc), date: i.start!, due: av ? undefined : i.end, open: true, repeat: 'none', who: i.client, ref: i.ref, vat: t.ht ? +(t.tax / t.ht * 100).toFixed(4) : 0, site: i.site, createdAt: at }
}
/** Une facture tirée d'un devis : reprend les lignes et retire les acomptes déjà facturés */
export function fromQuote(q: Item, d: Pick<Data, 'items'>, id: string, now: string, share?: number): Item {
  const base = { id, type: 'piece' as const, pk: 'facture' as const, state: 'brouillon', projectId: q.projectId, client: q.client, address: q.address, siren: q.siren, regime: q.regime, op: q.op, site: q.site, quote: q.id, start: now, end: addDays(now, 30), note: q.note, createdAt: new Date().toISOString() }, r = pieceTotals(q).rates
  if (share) return { ...base, title: `Acompte de ${share} % sur le devis ${q.ref ?? ''}`.trim(), lines: r.map(x => ({ t: `Acompte de ${share} % sur le devis ${q.ref ?? ''}${r.length > 1 ? `, part à ${x.v} %` : ''}`, q: 1, u: 'forfait', p: Math.round(x.ht * share / 100), v: x.v })) }
  const paid = d.items.filter(i => i.type === 'piece' && i.pk === 'facture' && i.quote === q.id && i.state !== 'brouillon')
  return { ...base, title: q.title, lines: [...(q.lines ?? []).map(l => ({ ...l })), ...paid.flatMap(i => pieceTotals(i).rates.map(x => ({ t: `Déjà facturé, ${i.ref}`, q: 1, u: '', p: -x.ht, v: x.v })))] }
}
export const creditOf = (f: Item, id: string, now: string): Item => ({ ...f, id, pk: 'avoir', state: 'brouillon', ref: undefined, title: `Annule la facture ${f.ref}`, quote: f.id, start: now, end: undefined, lines: f.lines?.map(l => ({ ...l, p: -l.p })), createdAt: new Date().toISOString() })
export const clientsOf = (d: Pick<Data, 'contacts' | 'items'>): Pick<Contact, 'name' | 'address' | 'siren'>[] => { const seen = new Map<string, Pick<Contact, 'name' | 'address' | 'siren'>>(); for (const c of d.contacts) seen.set(c.org || c.name, { name: c.org || c.name, address: c.address, siren: c.siren }); for (const i of d.items) if (i.type === 'piece' && i.client) { const o = seen.get(i.client); seen.set(i.client, { name: i.client, address: i.address || o?.address, siren: i.siren || o?.siren }) } return [...seen.values()] }
