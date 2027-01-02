import type { Data, Money } from '../types.ts'
import { addDays, daysBetween } from './logic.ts'

/** Factures pas encore payées. Elles ne comptent dans aucun total tant qu'elles restent ouvertes. */
export const openBills = (d: Data, kind?: Money['kind'], projectId?: string) => d.money.filter(m => m.open && (!kind || m.kind === kind) && (!projectId || m.projectId === projectId)).sort((a, b) => dueOf(a).localeCompare(dueOf(b)))
/** Sans date limite, une facture est attendue 30 jours après son émission */
export const dueOf = (m: Money) => m.due ?? addDays(m.date, 30)
export const lateDays = (m: Money, now: string) => Math.max(0, daysBetween(dueOf(m), now))
/** Relancée depuis moins de 7 jours : on laisse au client le temps de répondre */
export const waiting = (m: Money, now: string) => !!m.chased && daysBetween(m.chased, now) < 7
export const sumOf = (l: Money[]) => l.reduce((s, m) => s + m.amount, 0)

/** Signature d'une relance : le dirigeant et sa société, sinon le projet */
export const signOf = (d: Data, m: Money) => { const p = d.projects.find(x => x.id === m.projectId), c = d.companies.find(x => x.id === p?.companyId); return c?.manager ? `${c.manager}\n${c.name}` : c?.name ?? p?.name ?? '' }
/** Factures d'un chantier. Le reste à facturer n'est donné que si la TVA de chaque facture est connue. */
export function billed(d: Data, id: string, market?: number) {
  const l = d.money.filter(m => m.site === id && m.kind === 'income' && m.repeat === 'none'), ht = l.every(m => m.vat !== undefined) ? l.reduce((s, m) => s + Math.round(m.amount / (1 + m.vat! / 100)), 0) : undefined
  return { count: l.length, total: sumOf(l), paid: sumOf(l.filter(m => !m.open)), left: market !== undefined && ht !== undefined ? market - ht : undefined }
}
const fr = (s: string) => s.split('-').reverse().join('/')
/** Message de relance, plus ferme quand le retard grandit */
export function chaseText(m: Money, from: string, now: string) {
  const n = lateDays(m, now), ref = m.ref ? `la facture ${m.ref}` : `la facture « ${m.label} »`, sum = (m.amount / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
  const subject = `${n > 30 && m.chased ? 'Dernière relance' : n > 0 ? 'Relance' : 'Rappel'} : ${m.ref ? `facture ${m.ref}` : m.label}`
  const body = n === 0 ? `Je me permets de vous rappeler que ${ref}, d’un montant de ${sum}, arrive à échéance le ${fr(dueOf(m))}.\n\nPouvez-vous me confirmer que le règlement est prévu ?`
    // Jamais relancé : ne pas parler de messages que le client n'a pas reçus
    : n <= 30 || !m.chased ? `Sauf erreur de ma part, ${ref}, d’un montant de ${sum}, devait être réglée le ${fr(dueOf(m))}. Je n’ai pas encore reçu votre paiement.\n\nPouvez-vous m’indiquer la date prévue pour le règlement ? S’il est déjà parti, ne tenez pas compte de ce message.`
    : `Malgré mes précédents messages, ${ref}, d’un montant de ${sum}, reste impayée. Elle devait être réglée le ${fr(dueOf(m))}, soit ${n} jours de retard.\n\nMerci de procéder au règlement sous 8 jours, ou de m’appeler pour convenir d’une solution.`
  return { subject, body: `Bonjour,\n\n${body}\n\nCordialement,\n${from}` }
}

/** Prochain numéro de situation d'un chantier. Un paiement partiel ne compte pas comme une nouvelle facture. */
export function nextBill(l: Money[], site: string): number {
  const own = l.filter(m => m.site === site && m.kind === 'income'), n = own.flatMap(m => { const x = m.label.match(/situation\s*n?°?\s*(\d+)/i); return x ? [+x[1]] : [] })
  return n.length ? Math.max(...n) + 1 : new Set(own.map(m => m.ref || m.id)).size + 1
}
