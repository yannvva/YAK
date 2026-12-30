import { addDays, daysBetween, totals } from './logic.ts'
import { runsOf } from './enchaine.ts'
import type { Data, Goal, Item, Metric, Project, Task } from '../types.ts'

/* Objectifs, temps passé, et ce qui se dessine si rien ne change. Que des calculs sur tes données. */
export const METRICS: Record<Metric, { name: string; unit: string; hint: string }> = { revenus: { name: 'Revenus', unit: '€', hint: 'Additionnés dans Argent depuis le début' }, resultat: { name: 'Résultat', unit: '€', hint: 'Revenus moins dépenses' }, abonnes: { name: 'Abonnés', unit: 'abonnés', hint: 'Total des comptes suivis' }, taches: { name: 'Tâches terminées', unit: 'tâches', hint: 'Comptées depuis le début' }, libre: { name: 'Autre chiffre', unit: '', hint: 'Tu notes la valeur toi-même' } }
const fansNow = (d: Data, pid?: string) => d.items.filter(i => i.type === 'reseau' && (!pid || i.projectId === pid)).reduce((n, i) => n + (i.fans ?? 0), 0)
/** Valeur du jour ; les montants sont en centimes */
export function valueOf(i: Pick<Item, 'goal' | 'start' | 'projectId'>, d: Data, now: string): number {
  const g = i.goal!, from = i.start ?? now
  if (g.metric === 'revenus' || g.metric === 'resultat') { const t = totals(d.money, from, now, i.projectId); return g.metric === 'revenus' ? t.income : t.net }
  if (g.metric === 'abonnes') return fansNow(d, i.projectId); if (g.metric === 'taches') return d.tasks.filter(t => t.done && t.doneAt && t.doneAt.slice(0, 10) >= from && (!i.projectId || t.projectId === i.projectId)).length
  return g.log?.at(-1)?.[1] ?? g.base
}
export const baseOf = (m: Metric, d: Data, pid?: string) => m === 'abonnes' ? fansNow(d, pid) : 0
export type Pace = { cur: number; pct: number; /** où il faudrait en être aujourd'hui */ due: number; gap: number; left: number; state: 'atteint' | 'avance' | 'rythme' | 'retard' | 'rate' | 'debut'; /** valeur prévue à la date limite */ end?: number; /** jour où la cible serait atteinte */ eta?: string }
export function paceOf(i: Item, d: Data, now: string): Pace {
  const g = i.goal!, start = i.start ?? i.createdAt.slice(0, 10), stop = i.end ?? addDays(start, 90), cur = valueOf(i, d, now), span = g.target - g.base, days = Math.max(1, daysBetween(start, stop)), past = Math.max(0, Math.min(days, daysBetween(start, now))), got = cur - g.base, pct = span ? got / span : 1, share = past / days, due = g.base + span * share, left = daysBetween(now, stop), ahead = span >= 0 ? cur - due : due - cur
  const rate = past ? got / past : 0, end = past >= 3 ? g.base + rate * days : undefined, need = rate && Math.sign(rate) === Math.sign(span) ? Math.ceil(span / rate) : undefined
  return { cur, pct, due, gap: cur - due, left, end, eta: past >= 3 && need !== undefined && need < 3650 ? addDays(start, need) : undefined, state: pct >= 1 ? 'atteint' : left < 0 ? 'rate' : past < Math.min(7, days * .1) ? 'debut' : ahead < -Math.abs(span) * .08 ? 'retard' : ahead > Math.abs(span) * .08 ? 'avance' : 'rythme' }
}
export const fmtGoal = (g: Pick<Goal, 'metric' | 'unit'>, n: number) => g.metric === 'revenus' || g.metric === 'resultat' ? `${Math.round(n / 100).toLocaleString('fr-FR')} €` : `${(Math.round(n * 10) / 10).toLocaleString('fr-FR')}${g.unit ? ` ${g.unit}` : METRICS[g.metric].unit ? ` ${METRICS[g.metric].unit}` : ''}`

/** Temps : un total par jour et par tâche, en minutes */
export const addTime = (t: Pick<Task, 'time'>, day: string, min: number): [string, number][] => { const m = new Map(t.time ?? []); m.set(day, Math.max(0, (m.get(day) ?? 0) + Math.round(min))); return [...m].filter(x => x[1] > 0).sort((a, b) => a[0].localeCompare(b[0])) }
export const spentOn = (t: Pick<Task, 'time'>, from = '', to = '9') => (t.time ?? []).reduce((n, [d, m]) => n + (d >= from && d <= to ? m : 0), 0)
export const spentAll = (l: Task[], from = '', to = '9') => l.reduce((n, t) => n + spentOn(t, from, to), 0)
export const hm = (min: number) => min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ` ${String(min % 60).padStart(2, '0')}` : ''}`
/** « 1h30 », « 1,5 h », « 45 », « 45 min » en minutes */
export function toMin(s: string): number | null { const t = s.trim().toLowerCase().replace(',', '.'); let m = t.match(/^(\d{1,2})\s*(?:h|:)\s*(\d{1,2})?$/); if (m) return +m[1] * 60 + +(m[2] ?? 0) || null; m = t.match(/^(\d{1,2}(?:\.\d+)?)\s*h(?:eures?)?$/); if (m) return Math.round(+m[1] * 60) || null; m = t.match(/^(\d{1,4})\s*(?:m|min|minutes?)?$/); return m ? +m[1] || null : null }
export type Yield = { min: number; cost: number; /** encaissé moins dépensé */ net: number; /** net moins le coût du temps */ real: number; /** net gagné par heure passée */ hour: number | null }
export function yieldOf(p: Project, d: Data, from: string, to: string): Yield { const min = spentAll(d.tasks.filter(t => t.projectId === p.id), from, to), net = totals(d.money, from, to, p.id).net, cost = Math.round(min / 60 * (p.hour ?? 0)); return { min, cost, net, real: net - cost, hour: min >= 30 ? Math.round(net / (min / 60)) : null } }
/** Chantiers avec du temps noté : prix hors taxe, dépenses rattachées, temps */
export const sitesTime = (p: Project, d: Data) => d.items.filter(i => i.type === 'chantier' && i.projectId === p.id).flatMap(i => { const min = spentAll(d.tasks.filter(t => t.site === i.id)); if (!min) return []; const buy = d.money.filter(m => m.site === i.id && m.kind === 'expense' && !m.open).reduce((n, m) => n + m.amount, 0), cost = Math.round(min / 60 * (p.hour ?? 0)); return [{ i, min, buy, cost, left: (i.amount ?? 0) - buy - cost }] })

export type Ahead = { key: string; level: 'urgent' | 'soon'; title: string; why: string; projectId?: string; page: 'chantiers' | 'apercu' | 'taches'; to?: string; due?: string }
const pl = (n: number, one: string, many = one + 's') => `${n} ${n > 1 ? many : one}`
/** Ce qui va arriver si le rythme reste le même */
export function ahead(d: Data, now: string): Ahead[] {
  const out: Ahead[] = [], idle = new Set(d.projects.filter(p => p.status === 'pause').map(p => p.id))
  for (const i of d.items) {
    if (idle.has(i.projectId ?? '')) continue
    if (i.type === 'chantier' && (i.state === 'encours' || i.state === 'reception') && i.start && i.end && i.start < now && i.end > i.start) {
      const past = daysBetween(i.start, now), all = daysBetween(i.start, i.end), k = (i.progress ?? 0) / 100; if (past < 7 || k >= 1) continue
      if (k >= .05) { const end = addDays(i.start, Math.round(past / k)), late = daysBetween(i.end, end); if (late >= 3) out.push({ key: 'pvc' + i.id, level: late >= 14 ? 'urgent' : 'soon', title: `${i.title} : ${pl(late, 'jour')} de retard à ce rythme`, why: `${i.progress} % faits en ${pl(past, 'jour')}. Fin vers le ${end.split('-').reverse().join('/')} au lieu du ${i.end.split('-').reverse().join('/')}, d’après l’avancement noté.`, projectId: i.projectId, page: 'chantiers', due: i.end }) }
      else if (past / all > .25) out.push({ key: 'pvc' + i.id, level: 'soon', title: `${i.title} : ${Math.round(past / all * 100)} % du délai passé, presque rien de fait`, why: 'Ou l’avancement n’est pas à jour : note-le sur la fiche.', projectId: i.projectId, page: 'chantiers', due: i.end })
    }
    if (i.type === 'objectif' && i.state === 'actif' && i.goal) { const p = paceOf(i, d, now); if (p.state === 'retard' && p.end !== undefined) out.push({ key: 'pvo' + i.id, level: 'soon', title: `Objectif « ${i.title} » : ${fmtGoal(i.goal, p.end)} à ce rythme`, why: `Cible ${fmtGoal(i.goal, i.goal.target)}${i.end ? ` le ${i.end.split('-').reverse().join('/')}` : ''}. Aujourd’hui ${fmtGoal(i.goal, p.cur)}, il faudrait ${fmtGoal(i.goal, p.due)}.`, projectId: i.projectId, page: 'apercu', to: i.projectId ? undefined : 'objectifs', due: i.end }) }
  }
  // Objectif du mois d'un projet, quel que soit son métier : ce que donnerait le mois au même rythme
  const [y, m, dd] = now.split('-').map(Number), all = new Date(y, m, 0).getDate(); if (dd >= 10 && dd < all) for (const p of d.projects) { if (!p.goal || idle.has(p.id) || p.by) continue; const got = totals(d.money, `${now.slice(0, 7)}-01`, now, p.id).income, end = Math.round(got / dd * all); if (end < p.goal * .85) out.push({ key: 'pvm' + p.id + now.slice(0, 7), level: 'soon', title: `${p.name} finira le mois vers ${fmtGoal({ metric: 'revenus' }, end)} au lieu de ${fmtGoal({ metric: 'revenus' }, p.goal)}`, why: `${fmtGoal({ metric: 'revenus' }, got)} notés en ${dd} jours.`, projectId: p.id, page: 'apercu' }) }
  // Une étape en retard décale toute la suite
  for (const r of runsOf(d.tasks)) if (r.next?.due && r.end && !idle.has(r.projectId ?? '')) { const late = daysBetween(r.next.due, now); if (late >= 3 && r.all.some(t => t.locked && !t.done)) out.push({ key: 'pvr' + r.id, level: late >= 10 ? 'urgent' : 'soon', title: `« ${r.name} » glisse de ${pl(late, 'jour')}`, why: `« ${r.next.title} » bloque la suite. Fin vers le ${addDays(r.end, late).split('-').reverse().join('/')}.`, projectId: r.projectId, page: 'taches', due: r.next.due }) }
  // Charge : ce qui est prévu cette semaine, comparé à ce qui se termine d'habitude
  const from = addDays(now, -28), done = d.tasks.filter(t => t.done && t.doneAt && t.doneAt.slice(0, 10) > from).length / 4, plan = d.tasks.filter(t => !t.done && !t.locked && t.wait === undefined && t.due && t.due <= addDays(now, 7) && !idle.has(t.projectId ?? '')).length
  if (done >= 2 && plan >= 6 && plan > done * 1.5) out.push({ key: 'pvt', level: 'soon', title: `${plan} tâches prévues d’ici 7 jours, tu en finis ${Math.round(done)} par semaine`, why: 'Moyenne des quatre dernières semaines. Reporte ou confie ce qui peut attendre.', page: 'taches' })
  return out
}
