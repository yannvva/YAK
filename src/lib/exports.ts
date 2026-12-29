import type { Data } from '../types.ts'
import { STATES, STATUS, KINDS } from '../types.ts'
import { blocks, flat, typed, type Tab, type V } from './makefile.ts'
import { MONEY_COLS, moneyRows } from './moneyfile.ts'
import { CAL_COLS, calCells, calRows } from './calfile.ts'
import { CONTACT_COLS, contactRows } from './people.ts'
import { pieceTotals } from './piece.ts'

export const SETS = { argent: 'Argent', taches: 'Tâches', calendrier: 'Calendrier', contacts: 'Contacts', devis: 'Devis et factures', projets: 'Projets', societes: 'Sociétés', produits: 'Produits' } as const
export type SetId = keyof typeof SETS
const day = (d?: string): V => d && /^\d{4}-\d{2}-\d{2}/.test(d) ? { d: d.slice(0, 10) } : undefined, eur = (c?: number): V => c === undefined ? undefined : { eur: c / 100 }
/** Un tableau exact, tiré des données de YAK : l'IA n'y recopie aucun chiffre */
export function tabOf(k: SetId, d: Data, pid?: string): Tab {
  const inP = <T extends { projectId?: string }>(l: T[]) => l.filter(x => !pid || x.projectId === pid), P = (id?: string) => d.projects.find(p => p.id === id)?.name, name = SETS[k]
  switch (k) {
    case 'argent': { const c = MONEY_COLS.map(x => x[1]), i = c.findIndex(x => /montant/i.test(x)); return { name, cols: c, rows: moneyRows(d, pid).map(r => r.map((v, j): V => j === i && typeof v === 'number' ? { eur: v } : v)) } }
    case 'calendrier': return { name, cols: CAL_COLS.map(x => x[1]), rows: calCells(calRows(d, pid)).map(r => r.map((v): V => v && typeof v === 'object' && 't' in v ? v.t : v as V)) }
    case 'contacts': return { name, cols: CONTACT_COLS.slice(0, 10).map(x => x[1]), rows: contactRows(d, pid) }
    case 'taches': return { name, cols: ['Tâche', 'Projet', 'Pour le', 'Priorité', 'État', 'Responsable', 'Notes'], rows: inP(d.tasks).sort((a, b) => +a.done - +b.done || (a.due ?? '9').localeCompare(b.due ?? '9')).map(t => [t.title, P(t.projectId), day(t.due), t.high ? 'Haute' : '', t.done ? 'Terminée' : t.doing ? 'En cours' : 'À faire', t.who, t.note]) }
    case 'devis': return { name, cols: ['Numéro', 'Type', 'Objet', 'Client', 'Projet', 'Date', 'État', 'Total HT', 'TVA', 'Total TTC'], rows: inP(d.items).filter(i => i.type === 'piece').sort((a, b) => (b.start ?? '').localeCompare(a.start ?? '')).map(i => { const t = pieceTotals(i); return [i.ref ?? 'Brouillon', i.pk === 'facture' ? 'Facture' : i.pk === 'avoir' ? 'Avoir' : 'Devis', i.title, i.client, P(i.projectId), day(i.start), STATES.piece[i.state] ?? i.state, eur(t.ht), eur(t.ttc - t.ht), eur(t.ttc)] }), sum: [7, 8, 9] }
    case 'projets': return { name, cols: ['Projet', 'Type', 'État', 'Site', 'Description', 'Tâches ouvertes', 'Société'], rows: d.projects.filter(p => !pid || p.id === pid).map(p => [p.name, KINDS[p.kind ?? 'site'].label, STATUS[p.status], p.url, p.description, d.tasks.filter(t => t.projectId === p.id && !t.done).length, d.companies.find(c => c.id === p.companyId)?.name]) }
    case 'societes': return { name, cols: ['Société', 'Forme', 'SIREN', 'SIRET', 'TVA', 'Adresse', 'Dirigeant', 'Capital', 'RCS'], rows: d.companies.map(c => [c.name, c.legal, c.siren, c.siret, c.tva, c.address, c.manager, c.capital, c.rcs]) }
    case 'produits': return { name, cols: ['Produit', 'Projet', 'État', 'Prix', 'Coût', 'Stock', 'Référence'], rows: inP(d.items).filter(i => i.type === 'produit' || i.type === 'offre').map(i => [i.title, P(i.projectId), STATES[i.type][i.state] ?? i.state, eur(i.price), eur(i.cost), i.stock, i.sku ?? i.asin]) }
  }
}
/** Tableaux écrits dans un texte (| a | b |), avec les nombres, dates et montants reconnus */
export function tabsIn(text: string, title: string): Tab[] {
  let h = title; return blocks(text).flatMap((b): Tab[] => { if (b.k === 'h') h = flat(b.text); if (b.k !== 'table') return []; const rows = b.rows.map(r => b.cols.map((_, i) => typed(flat(r[i] ?? '')))), sum = b.cols.flatMap((c, i) => /montant|total|prix|co[ûu]t|d[ée]pense|revenu/i.test(c) && !/unitaire|pu\b/i.test(c) && rows.length > 1 && rows.every(r => r[i] === '' || typeof r[i] === 'object' && 'eur' in (r[i] as object)) && !/total/i.test(String(rows.at(-1)?.[0] ?? '')) ? [i] : []); return [{ name: h, cols: b.cols.map(flat), rows, ...(sum.length && { sum }) }] })
}
export const fileName = (s: string) => s.normalize('NFC').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80) || 'YAK'
