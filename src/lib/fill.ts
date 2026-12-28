import type { Data, Item, Money } from '../types.ts'
import { asinOf, offerOf, unit, cover, reorder } from './amazon.ts'
import { addDays, hostOf, parseAmount, today } from './logic.ts'
import { fold } from './quick.ts'

type V = Record<string, any>
const uniq = (l: (string | undefined)[]) => [...new Map(l.filter((x): x is string => !!x?.trim()).map(x => [fold(x.trim()), x.trim()])).values()]
/** Propositions tirées de tes données, les plus récentes d'abord */
export function suggest(coll: string, key: string, d: Data, v: V): string[] {
  const near = <T extends { projectId?: string; createdAt: string }>(l: T[]) => [...l].sort((a, b) => +(b.projectId === v.projectId) - +(a.projectId === v.projectId) || b.createdAt.localeCompare(a.createdAt))
  if (key === 'who') return uniq([...near(d.contacts).filter(c => v.kind === 'income' ? c.role !== 'Fournisseur' : c.role !== 'Client').map(c => c.name), ...near(d.money).filter(m => m.kind === v.kind).map(m => m.who), ...near(d.items).map(i => v.kind === 'income' && i.type === 'achat' ? undefined : i.client)])
  if (key === 'client') return uniq([...near(d.contacts).filter(c => coll === 'achat' ? c.role === 'Fournisseur' : c.role !== 'Fournisseur').map(c => c.name), ...near(d.items).filter(i => i.type === coll || coll === 'achat' && i.type === 'offre').map(i => i.client)])
  if (key === 'label') return uniq(near(d.money).filter(m => m.kind === v.kind).map(m => m.label)).slice(0, 40)
  if (key === 'category') return uniq([...(coll === 'docs' ? near(d.docs).map(x => x.category) : coll === 'deadlines' ? near(d.deadlines).map(x => x.category) : near(d.items).filter(i => i.type === coll).map(i => i.category))])
  if (key === 'role') return uniq(d.contacts.map(c => c.role)); if (key === 'usage') return uniq([...d.mailboxes.map(m => m.usage), 'Service client', 'Facturation', 'Contact'])
  if (key === 'place') return uniq(near(d.items).filter(i => i.type === coll).map(i => i.place)); if (key === 'asin' && coll === 'achat') return uniq(near(d.items).filter(i => i.type === 'offre').map(i => i.asin))
  if (key === 'brand' || key === 'market') return uniq(near(d.items).map(i => i[key]))
  if (key === 'branch' || key === 'version' || key === 'engine') return uniq(near(d.items).map(i => i[key as keyof Item] as string)); return []
}
/** Numéro suivant : F-2026-034 donne F-2026-035 */
export function nextRef(d: Data, projectId?: string) {
  const l = d.money.filter(m => m.kind === 'income' && m.ref && /\d$/.test(m.ref)).sort((a, b) => +(b.projectId === projectId) - +(a.projectId === projectId) || b.date.localeCompare(a.date) || b.ref!.localeCompare(a.ref!)), m = l[0]?.ref?.match(/^(.*?)(\d+)$/)
  return m ? m[1] + String(+m[2] + 1).padStart(m[2].length, '0') : undefined
}
const CAT: Record<string, [RegExp, string][]> = {
  deadlines: [[/domaine|\.fr|\.com/, 'Domaine'], [/assur|decennale|rc pro/, 'Assurance'], [/tva|impot|cfe|urssaf|is\b|liasse/, 'Impôts'], [/contrat|bail|abonnement/, 'Contrat'], [/lancement|mise en ligne|sortie/, 'Lancement']],
  docs: [[/kbis/, 'Kbis'], [/facture|avoir/, 'Facture'], [/contrat|marche|bail|devis/, 'Contrat'], [/assur|decennale|attestation/, 'Assurance'], [/logo|photo|image|visuel/, 'Logo et images'], [/statut|cgv|mention|juridique/, 'Juridique']],
}
const eur = (c: number) => (c / 100).toFixed(2).replace('.', ',')
/** Ce qu'une saisie permet de remplir ailleurs. Un champ déjà rempli n'est jamais remplacé. */
export function autofill(coll: string, key: string, v: V, d: Data): V {
  const out: V = {}, put = (k: string, x: unknown) => { if (x !== undefined && x !== '' && !v[k]) out[k] = x }, val = String(v[key] ?? ''), t = fold(val)
  if (key === 'asin' && coll === 'offre') { const a = asinOf(val); if (a && a !== val) out.asin = a }
  if (key === 'title' && CAT[coll]) { const c = CAT[coll].find(x => x[0].test(t)); if (c) put('category', c[1]) }
  if (coll === 'money' && (key === 'label' || key === 'who')) {
    const old = d.money.filter(m => fold((key === 'label' ? m.label : m.who) ?? '') === t && m.kind === v.kind).sort((a, b) => b.date.localeCompare(a.date))[0] as Money | undefined
    if (t && old) { put('projectId', old.projectId); if (key === 'label') { put('who', old.who); put('vat', old.vat === undefined ? undefined : String(old.vat)); if (!v.open) put('amount', eur(old.amount)) } }
    if (key === 'who' && t) put('projectId', d.contacts.find(c => fold(c.name) === t)?.projectId)
  }
  const same = coll === 'achat' ? asinOf(String(v.asin ?? '')) ? d.items.find(i => i.type === 'offre' && i.asin === asinOf(String(v.asin))) : v.asin ? undefined : v.title ? offerOf({ ...v, asin: undefined } as Item, d.items) : undefined : undefined
  if (coll === 'achat' && (key === 'asin' || key === 'title')) { const o = same; if (o) { put('title', o.title); put('client', o.client); put('projectId', o.projectId); put('end', addDays(v.start || today(), o.lead ?? 30)) } }
  if (coll === 'achat' && (key === 'asin' || key === 'qty')) { const o = same, n = Number(v.qty); if (o?.cost && n > 0) put('amount', eur(o.cost * n)) }
  if (coll === 'env' && key === 'url') put('title', hostOf(val)); if (coll === 'mailboxes' && key === 'address') { const dom = val.split('@')[1]; if (dom) put('projectId', d.projects.find(p => hostOf(p.url) === dom.toLowerCase())?.id) }
  if (coll === 'contacts' && key === 'email') { const dom = val.split('@')[1]?.toLowerCase(), c = dom && !/gmail|outlook|hotmail|yahoo|orange|free|icloud/.test(dom) ? d.contacts.find(x => x.email?.toLowerCase().endsWith('@' + dom)) : undefined; put('projectId', c?.projectId); put('role', c?.role) }
  return out
}
/** Résultat en direct sous le formulaire, et doublon éventuel */
export function insight(coll: string, v: V, d: Data, id?: string): { lines: [string, string, boolean?][]; warn?: string } {
  const a = (k: string) => { const n = parseAmount(String(v[k] ?? '')); return n === null ? undefined : n }, n = (k: string) => { const x = Number(String(v[k] ?? '').replace(',', '.')); return v[k] === '' || v[k] === undefined || !Number.isFinite(x) ? undefined : x }, E = (c: number) => eur(c) + ' €', lines: [string, string, boolean?][] = []; let warn: string | undefined
  if (coll === 'offre') {
    const i = { type: 'offre', state: v.state, price: a('price'), cost: a('cost'), ship: a('ship'), fee: a('fee'), rate: n('rate'), vat: n('vat'), stock: n('stock'), way: n('way'), sold: n('sold'), lead: n('lead') } as Item, u = unit(i), c = cover(i)
    if (u) { lines.push(['Gain net par unité', E(u.net), u.net <= 0], ['Marge', `${u.margin} %`, u.margin <= 0]); if (u.roi !== null) lines.push(['Retour sur achat', `${u.roi} %`, u.roi <= 0]); if (!u.known) warn = 'Ajoute le prix d’achat et les frais FBA pour un gain exact.' }
    if (c.days !== null) lines.push(['Stock restant', `${c.days} jours`, c.days < 15]); const r = reorder(i, d.items); if (r) lines.push(['À recommander', `${r} unités`])
    const same = d.items.find(x => x.type === 'offre' && x.id !== id && v.asin && x.asin === asinOf(String(v.asin)) && (x.sku ?? '') === (v.sku ?? '')); if (same) warn = `Déjà suivi : ${same.title}.`
  }
  if (coll === 'produit') { const p = a('price'), c = a('cost'); if (p && c !== undefined) lines.push(['Marge par unité', E(p - c), p <= c], ['Taux de marge', `${Math.round((p - c) / p * 100)} %`, p <= c]) }
  if (coll === 'achat') { const q = n('qty'), m = a('amount'); if (q && m) lines.push(['Coût par unité', E(Math.round(m / q))]) }
  if (coll === 'chantier') { const m = a('amount'), p = n('progress'); if (m && p !== undefined) lines.push(['Réalisé', E(Math.round(m * p / 100))], ['Reste à faire', E(Math.round(m * (100 - p) / 100))]) }
  if (coll === 'money' && v.open && v.kind === 'income' && v.who) { const l = d.money.filter(m => m.open && m.kind === 'income' && m.id !== id && fold(m.who ?? '') === fold(v.who)); if (l.length) lines.push(['Déjà en attente chez ce client', E(l.reduce((s, m) => s + m.amount, 0))]) }
  const dup = (l: { id: string }[], f: (x: any) => string | undefined, mine: unknown, what: string) => { const x = mine && l.find(x => x.id !== id && fold(f(x) ?? '') === fold(String(mine).trim())); if (x) warn = `${what} existe déjà.` }
  if (coll === 'contacts') { dup(d.contacts, x => x.name, v.name, 'Un contact à ce nom'); dup(d.contacts, x => x.email, v.email, 'Un contact avec cette adresse') }
  if (coll === 'mailboxes') dup(d.mailboxes, x => x.address, v.address, 'Cette adresse'); if (coll === 'companies') dup(d.companies, x => x.siren, String(v.siren ?? '').replace(/\D/g, ''), 'Une société avec ce SIREN')
  if (coll === 'money' && v.ref) dup(d.money.filter(m => m.kind === v.kind), x => x.ref, v.ref, 'Ce numéro de facture'); if (coll === 'tasks' && !id) dup(d.tasks.filter(t => !t.done && (t.projectId ?? '') === (v.projectId ?? '')), x => x.title, v.title, 'Une tâche au même nom')
  return { lines, warn }
}
