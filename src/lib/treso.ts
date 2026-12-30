import { addDays, daysBetween, occurrences } from './logic.ts'
import type { Data } from '../types.ts'

/** Trésorerie : le solde connu, puis jour par jour ce qui est prévu. Les paiements des clients sont comptés à part, car ils ne sont pas sûrs. */
export const SOLDE = 'bk-solde'
export const balanceOf = (d: Pick<Data, 'sync'>) => d.sync.find(s => s.id === SOLDE)?.bank
export type Treso = { /** solde lu et sa date */ read: { amount: number; date: string }; /** solde estimé aujourd'hui */ today: number; /** dans 30 et 90 jours, sans puis avec les factures clients */ d30: [number, number]; d90: [number, number]; /** jour le plus bas des 90 jours, sans compter les clients */ low: { date: string; amount: number }; /** premier jour sous zéro, sans les clients */ dry?: string; /** âge du solde, en jours */ age: number; due: number; owed: number; /** courbe sur 90 jours, [jour, sans, avec] */ curve: [string, number, number][] }
export function treso(d: Pick<Data, 'sync' | 'money'>, now: string): Treso | null {
  const read = balanceOf(d); if (!read) return null; const end = addDays(now, 90), sign = (k: string) => k === 'income' ? 1 : -1
  // Les ventes Stripe arrivent en banque plus tard et moins les frais : elles ne sont pas ajoutées au solde lu
  const paid = d.money.filter(m => !m.open && !m.id.startsWith('stripe-')), today = read.amount + paid.reduce((n, m) => n + sign(m.kind) * m.amount * occurrences(m, addDays(read.date, 1), now).length, 0)
  const sure = new Map<string, number>(), hope = new Map<string, number>(), put = (m: Map<string, number>, k: string, v: number) => m.set(k, (m.get(k) ?? 0) + v); let due = 0, owed = 0
  for (const m of paid) for (const o of occurrences(m, addDays(now, 1), end)) put(sure, o, sign(m.kind) * m.amount)
  // Une facture à payer en retard sort demain ; un client en retard est espéré sous quinze jours
  for (const m of d.money) if (m.open) { const day = m.due ?? addDays(m.date, 30); if (m.kind === 'expense') { due += m.amount; const k = day <= now ? addDays(now, 1) : day; if (k <= end) put(sure, k, -m.amount) } else { owed += m.amount; const k = day <= now ? addDays(now, 15) : day; if (k <= end) put(hope, k, m.amount) } }
  let a = today, b = today, low = { date: now, amount: today }, dry: string | undefined = today < 0 ? now : undefined; const curve: Treso['curve'] = [[now, a, b]]
  for (let i = 1; i <= 90; i++) { const k = addDays(now, i), s = sure.get(k) ?? 0; a += s; b += s + (hope.get(k) ?? 0); if (a < low.amount) low = { date: k, amount: a }; if (a < 0) dry ??= k; curve.push([k, a, b]) }
  return { read, today, d30: [curve[30][1], curve[30][2]], d90: [a, b], low, dry, age: daysBetween(read.date, now), due, owed, curve }
}
