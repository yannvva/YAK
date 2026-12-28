import type { Task } from '../types.ts'
import { addDays, nextTask, parse } from './logic.ts'

export type State = 'todo' | 'doing' | 'wait' | 'done'
export const TASK_STATES: Record<State, string> = { todo: 'À faire', doing: 'En cours', wait: 'En attente', done: 'Terminé' }
/** Une chaîne vide compte : la tâche attend, sans dire qui */
export const stateOf = (t: Task): State => t.done ? 'done' : t.wait !== undefined ? 'wait' : t.doing ? 'doing' : 'todo'
export const loops = (t: Task) => !!t.repeat && t.repeat !== 'none'

/** Terminer : une tâche répétée repart à sa prochaine date, étapes remises à zéro */
export const donePart = (t: Task, now: string, at = new Date().toISOString()): Partial<Task> => loops(t)
  ? { due: nextTask(t, now), anchor: t.anchor ?? t.due, doing: false, wait: undefined, ...(t.steps && { steps: t.steps.map(s => ({ ...s, ok: false })) }) }
  : { done: true, doing: false, wait: undefined, doneAt: at }
export const statePart = (t: Task, s: State, now: string): Partial<Task> => s === 'done' ? donePart(t, now) : { done: false, doing: s === 'doing', wait: s === 'wait' ? t.wait ?? '' : undefined, doneAt: undefined }
/** Changer la date d'une tâche répétée change aussi son jour habituel */
export const duePart = (t: Task, due?: string): Partial<Task> => ({ due: due || (loops(t) ? t.due : undefined), ...(loops(t) && due && { anchor: due }) })

/** Lundi qui suit, jamais aujourd'hui */
export const nextMonday = (now: string) => addDays(now, (8 - parse(now).getDay()) % 7 || 7)
export type Bucket = 'late' | 'today' | 'tomorrow' | 'week' | 'later' | 'none' | 'wait'
export const BUCKETS: Record<Bucket, string> = { late: 'En retard', today: 'Aujourd’hui', tomorrow: 'Demain', week: '7 prochains jours', later: 'Plus tard', none: 'Sans date', wait: 'En attente' }
/** Une tâche en attente reste à part, sauf si sa date est arrivée : il faut alors relancer */
export const bucketOf = (t: Task, now: string): Bucket => t.due && t.due < now ? 'late' : t.due === now ? 'today' : t.wait !== undefined ? 'wait' : !t.due ? 'none' : t.due === addDays(now, 1) ? 'tomorrow' : t.due <= addDays(now, 7) ? 'week' : 'later'
export const byUrgency = (a: Task, b: Task) => +!!b.high - +!!a.high || (a.due ?? '9').localeCompare(b.due ?? '9') || a.createdAt.localeCompare(b.createdAt)
