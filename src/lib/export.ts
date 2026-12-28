import type { Data } from '../types.ts'
import { monthRange, occurrences } from './logic.ts'

/** Cellule sûre : ni séparateur cassé, ni formule exécutée par Excel */
const cell = (s: string) => { const t = /^[=+\-@\t\r]/.test(s) ? "'" + s : s; return /[";\n\r]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t }
const n = (x: number) => (x / 100).toFixed(2).replace('.', ',')
/** TVA comprise dans un montant TTC, en centimes */
export const taxOf = (m: { amount: number; vat?: number }) => Math.round(m.amount - m.amount / (1 + (m.vat ?? 0) / 100))
/** Mouvements d'un mois (2026-12) ou d'une année (2026) pour le comptable, une ligne par paiement, tous projets ou une société */
export function monthCsv(d: Data, month: string, companyId?: string) {
  const [from, to] = month.length === 4 ? [`${month}-01-01`, `${month}-12-31`] : monthRange(month), rows: { at: string; line: string[] }[] = []
  let income = 0, expense = 0, vatIn = 0, vatOut = 0
  for (const m of d.money) {
    if (m.open) continue
    const p = d.projects.find(x => x.id === m.projectId), c = d.companies.find(x => x.id === p?.companyId)
    if (companyId && c?.id !== companyId) continue
    for (const at of occurrences(m, from, to)) {
      if (m.kind === 'income') income += m.amount; else expense += m.amount
      const tax = m.vat === undefined ? undefined : taxOf(m); if (tax) { if (m.kind === 'income') vatIn += tax; else vatOut += tax }
      const v = (m.amount / 100).toFixed(2).replace('.', ',')
      rows.push({ at, line: [at.split('-').reverse().join('/'), cell(c?.name ?? ''), cell(p?.name ?? 'Sans projet'), cell(m.label), cell(m.who ?? ''), cell(m.ref ?? ''), (m.issued ?? '').split('-').reverse().join('/'), m.kind === 'income' ? v : '', m.kind === 'expense' ? v : '', m.vat === undefined ? '' : String(m.vat).replace('.', ','), tax === undefined ? '' : n(m.amount - tax), tax === undefined ? '' : n(tax), cell(m.doc ?? '')] })
    }
  }
  rows.sort((a, b) => a.at.localeCompare(b.at))
  return { count: rows.length, vatIn, vatOut, csv: '\ufeff' + [['Date', 'Société', 'Projet', 'Libellé', 'Client ou fournisseur', 'N° de facture', 'Date de facture', 'Revenu', 'Dépense', 'TVA %', 'Montant HT', 'Montant TVA', 'Justificatif'], ...rows.map(r => r.line), ['', '', '', 'Total', '', '', '', n(income), n(expense), '', '', '', '']].map(r => r.join(';')).join('\r\n') + '\r\n' }
}
