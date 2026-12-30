import { addDays, daysBetween, parse } from './logic.ts'
import { openBills, lateDays } from './invoice.ts'
import { paceOf } from './mesure.ts'
import type { Data, Item, Task } from '../types.ts'
/** Lundi de la semaine */
export const monday = (d: string) => addDays(d, -((parse(d).getDay() + 6) % 7))
export const reviews = (d: Pick<Data, 'items'>) => d.items.filter(i => i.type === 'revue').sort((a, b) => (b.start ?? '').localeCompare(a.start ?? ''))
export const reviewDue = (d: Pick<Data, 'items' | 'tasks'>, now: string) => { const k = parse(now).getDay(); return (k === 5 || k === 6 || k === 0) && d.tasks.length > 2 && !reviews(d).some(r => (r.start ?? '') >= monday(now)) }
export type Review = { from: string; done: Task[]; paid: number; fixed: number; pushes: number; late: Task[]; stuck: Task[]; bills: Data['money']; goals: Item[]; pool: Task[]; last?: { r: Item; picks: Task[] } }
/** Tout ce qu'il faut pour la revue, de lundi dernier à aujourd'hui (la semaine d'avant si on est lundi) */
export function reviewOf(d: Data, now: string): Review {
  const last0 = reviews(d)[0], from = last0?.start && daysBetween(last0.start, now) >= 3 && daysBetween(last0.start, now) <= 14 ? last0.start : addDays(now, -6), open = d.tasks.filter(t => !t.done), done = d.tasks.filter(t => t.done && t.doneAt && t.doneAt.slice(0, 10) >= from).sort((a, b) => b.doneAt!.localeCompare(a.doneAt!))
  const late = open.filter(t => t.due && t.due < now && !t.locked).sort((a, b) => a.due!.localeCompare(b.due!)), stuck = open.filter(t => t.wait !== undefined && !t.locked && !late.includes(t)), rank = (t: Task) => +!!t.high * 4 + +!!(t.due && t.due <= addDays(now, 7)) * 2 + +!!t.doing
  return { from, done, paid: d.money.filter(m => !m.open && m.kind === 'income' && m.repeat === 'none' && m.date >= from && m.date <= now).reduce((n, m) => n + m.amount, 0), fixed: d.items.filter(i => i.type === 'bug' && i.state === 'corrige' && (i.doneAt ?? '') >= from).length, pushes: d.sync.reduce((n, s) => n + (s.github?.commits.filter(c => c.at.slice(0, 10) >= from).length ?? 0), 0), late, stuck, bills: openBills(d, 'income').filter(m => lateDays(m, now) > 0), goals: d.items.filter(i => i.type === 'objectif' && i.state === 'actif' && i.goal && paceOf(i, d, now).state === 'retard'), pool: open.filter(t => !t.locked && t.wait === undefined).sort((a, b) => rank(b) - rank(a) || (a.due ?? '9').localeCompare(b.due ?? '9')).slice(0, 12), last: last0 && { r: last0, picks: (last0.picks ?? []).flatMap(id => d.tasks.find(t => t.id === id) ?? []) } }
}
