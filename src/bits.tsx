// Petites fonctions partagées par plusieurs pages. Rangées à part pour ne pas charger une page entière avec elles.
import { useState } from 'react'
import { Brain, CalendarPlus, Check, CircleAlert, CircleCheck, CircleDashed, CircleX, ListPlus, Mail, Megaphone, NotebookPen, Plus } from 'lucide-react'
import { newId, useApp } from './ctx'
import { day, when } from './ui'
import { findProject } from './lib/context'
import { parseRepo } from './lib/github'
import { addDays, monthRange, today } from './lib/logic'
import { fold, quickTask } from './lib/quick'
import { cash, readSales } from './lib/stripe'
import { unseal } from './lib/vault'
import { TASK_REPEAT, type Act, type Money, type Project, type RepoState, type Sales, type Sync, type Task } from './types'

let wiping = 0
export function useCopy() {
  const { toast } = useApp()
  return async (text: string, what: string, wipe?: boolean) => {
    // Au bout de 30 secondes, on n'efface que notre secret : si tu as copié autre chose entre-temps, on n'y touche pas
    const clean = async () => { try { if (await navigator.clipboard.readText() === text) { await navigator.clipboard.writeText(''); toast('Presse-papiers vidé') } } catch { toast('Pense à vider le presse-papiers : ton secret y est peut-être encore') } }
    try { await navigator.clipboard.writeText(text); toast(`${what} : copié`); clearTimeout(wiping); if (wipe) wiping = window.setTimeout(() => { if (document.hasFocus()) clean(); else addEventListener('focus', clean, { once: true }) }, 30_000) } catch { toast('Copie bloquée par le navigateur', true) }
  }
}
const RUN: Record<string, [string, string]> = { success: ['Tests réussis', 'good'], failure: ['Tests en échec', 'bad'], timed_out: ['Tests trop longs', 'bad'], startup_failure: ['Tests en échec', 'bad'], cancelled: ['Tests annulés', ''], skipped: ['Tests ignorés', ''], action_required: ['Action demandée', 'warn'] }
export function RunPill({ run }: { run: RepoState['run'] }) {
  if (!run) return <span className="pill">Pas de tests</span>
  const [l, k] = run.status !== 'completed' ? ['Tests en cours', 'warn'] : RUN[run.result ?? ''] ?? ['Tests terminés', '']
  const I = k === 'good' ? CircleCheck : k === 'bad' ? CircleX : k === 'warn' ? CircleAlert : CircleDashed
  return <span className={'pill ' + k}><I size={15} aria-hidden />{l}</span>
}
export const ghOf = (list: Sync[], p: Project) => { const s = list.find(x => x.id === 'gh-' + p.id); return s?.github && s.github.repo.toLowerCase() === parseRepo(p.repo)?.toLowerCase() ? s : s?.error ? { ...s, github: undefined } : undefined }
export const keyId = (p: Project) => 'cx-stripe-' + p.id
export const salesOf = (l: Sync[], p: Project) => l.find(s => s.id === 'st-' + p.id)
export function useStripe() {
  const { data, vault, store, demo, toast, save } = useApp(), [busy, setBusy] = useState<Record<string, boolean>>({})
  async function sync(p: Project, quiet?: boolean) {
    const s = data.secrets.find(x => x.id === keyId(p))
    if (demo) { if (!quiet) toast('Les ventes réelles s’affichent dans ta version installée'); return }
    if (!s || !vault) return
    setBusy(b => ({ ...b, [p.id]: true }))
    const base = { id: 'st-' + p.id, projectId: p.id, at: new Date().toISOString() }
    try {
      const sales = await readSales((await unseal(vault, s)).password, fetch, Date.now(), p.stripeBook ? lastBooked(data.money, p) : '')
      await store.save('sync', { ...base, sales })
      if (p.stripeBook) book(p, sales, save)
    } catch (e) { if (!quiet) toast((e as Error).message, true); const old = salesOf(data.sync, p); if (navigator.onLine) store.save('sync', { ...base, at: old?.sales ? old.at : base.at, sales: old?.sales, error: (e as Error).message }).catch(() => {}) } finally { setBusy(b => ({ ...b, [p.id]: false })) }
  }
  return { busy, sync, locked: !vault, has: (p: Project) => demo ? !!salesOf(data.sync, p) : data.secrets.some(x => x.id === keyId(p)) }
}
export function DayBars({ days, from, currency }: { days: number[]; from: string; currency: string }) {
  const [at, setAt] = useState<number | null>(null), top = Math.max(1, ...days), sum = days.reduce((a, b) => a + b, 0)
  return <div className="daybars"><div className="wbars" onPointerLeave={() => setAt(null)} role="img" aria-label={`Ventes des ${days.length} derniers jours : ${cash(sum, currency)} au total, ${cash(top, currency)} le meilleur jour`}>{days.map((v, i) => <span key={i} onPointerEnter={() => setAt(i)}><i style={{ height: `${Math.max(0, v) / top * 100}%` }} /></span>)}</div><p className="ends">{at === null ? <><span>{day(from)}</span><span>aujourd’hui</span></> : <span>{day(addDays(from, at))} : {cash(days[at], currency)}</span>}</p></div>
}
const ACT = { task: [ListPlus, 'Tâche'], post: [Megaphone, 'Publication'], deadline: [CalendarPlus, 'Échéance'], note: [NotebookPen, 'Note'], memory: [Brain, 'À retenir'], mail: [Mail, 'Mail prêt'] } as const
/** Exécute une action proposée, une fois validée par toi ; renvoie false si elle ne peut pas l'être */
export function useRunAct() {
  const { data, save, toast, go, setDraft } = useApp()
  return (a: Act, here?: string): boolean => {
    const named = a.project && a.project !== 'sans projet', pid = (named && findProject(a.project!, data.projects)) || here, base = { id: newId(), createdAt: new Date().toISOString(), projectId: pid }
    if (named && !pid) toast(`Projet « ${a.project} » non reconnu : à classer ensuite`, true)
    if (a.type === 'deadline' && !a.date) { toast('Cette échéance n’a pas de date : demande-la à l’agent', true); return false }
    if (a.type === 'note' && !pid) { toast('Choisis un projet : cette note n’en cite aucun', true); return false }
    if (a.type === 'task') save('tasks', { ...base, title: a.title, note: a.detail || undefined, due: a.date || undefined, done: false }, 'Tâche ajoutée')
    if (a.type === 'deadline') save('deadlines', { ...base, title: a.title, date: a.date!, anchor: a.date, category: 'Administratif', repeat: 'none', done: false }, 'Échéance ajoutée')
    if (a.type === 'note') save('notes', { ...base, title: a.title, body: a.detail ?? '', updatedAt: base.createdAt }, 'Note ajoutée')
    if (a.type === 'post') save('items', { ...base, type: 'post', state: a.date ? 'prepa' : 'idee', title: a.title, body: a.detail || undefined, start: a.date || undefined }, 'Publication ajoutée')
    if (a.type === 'memory') save('memories', { id: base.id, createdAt: base.createdAt, text: a.title, kind: 'decision', projectId: pid }, 'Gardé en mémoire')
    // L'adresse du destinataire est retrouvée ici, dans tes contacts : l'IA ne l'a jamais vue
    if (a.type === 'mail') { const to = a.to && data.contacts.find(c => c.email && (fold(c.name) === fold(a.to!) || fold(c.name).includes(fold(a.to!))))?.email; setDraft({ subject: a.title, text: a.detail, projectId: pid, to: to || undefined }); go('mail') }
    return true
  }
}
export function ActCard({ a, onRun }: { a: Act; onRun(): void }) {
  const [I, l] = ACT[a.type]
  return <div className="act"><I size={18} aria-hidden /><span className="grow"><b>{a.title}</b><small>{[l, a.type === 'mail' && a.to && `pour ${a.to}`, a.project !== 'sans projet' && a.project, a.date && when(a.date)].filter(Boolean).join(', ')}</small>{a.detail && <span className="adetail">{a.detail}</span>}</span>{a.done ? <span className="pill good"><Check size={14} aria-hidden />Fait</span> : <button className="btn ghost sm" onClick={onRun}>{a.type === 'mail' ? 'Ouvrir' : a.type === 'memory' ? 'Retenir' : 'Ajouter'}</button>}</div>
}
/** Dernier mois déjà reporté : la lecture repart de là pour ne sauter aucun mois */
const lastBooked = (l: Money[], p: Project) => l.filter(m => m.id.startsWith(`stripe-${p.id}-`)).map(m => m.id.slice(-7)).sort().pop() ?? ''
/** Une ligne par mois dans Argent, réécrite à chaque lecture : jamais de doublon */
export function book(p: Project, s: Sales, save: ReturnType<typeof useApp>['save']) {
  if (s.currency !== 'eur' || s.partial || !s.live) return
  const cur = today().slice(0, 7)
  for (const m of Object.keys(s.months)) save('money', { id: `stripe-${p.id}-${m}`, label: 'Ventes Stripe', projectId: p.id, kind: 'income', amount: Math.max(0, s.months[m]), date: m === cur ? today() : monthRange(m)[1], repeat: 'none', createdAt: new Date().toISOString() })
}
/** Ajoute une tâche depuis une phrase ; renvoie false si le titre est vide */
export function useQuickAdd(projectId?: string) {
  const { data, save } = useApp()
  return (text: string, base: Partial<Task> = {}) => { const { title, ...q } = quickTask(text, data.projects, today()); if (!title) return false; save('tasks', { ...base, ...q, id: newId(), title, projectId: q.projectId ?? base.projectId ?? projectId, ...(q.repeat && { anchor: q.due }), done: false, createdAt: new Date().toISOString() }, 'Tâche ajoutée'); return true }
}
/** Aperçu de ce que YAK a compris */
export function QuickHint({ text, projectId }: { text: string; projectId?: string }) {
  const { data, project } = useApp(), q = quickTask(text, data.projects, today()), p = project(q.projectId ?? projectId)
  return <span className="qhint">{q.title && <>{q.high && <span className="pill warn">Prioritaire</span>}{p && <span className="tag"><i style={{ background: p.color }} />{p.name}</span>}{q.due && <time>{when(q.due)}</time>}{q.repeat && <span>{TASK_REPEAT[q.repeat].toLowerCase()}</span>}</>}</span>
}
export function QuickAdd({ projectId }: { projectId?: string }) {
  const [t, setT] = useState(''), add = useQuickAdd(projectId)
  return <form className="quickadd" onSubmit={e => { e.preventDefault(); if (add(t)) setT('') }}><Plus size={18} aria-hidden /><input aria-label="Ajouter une tâche en une phrase" placeholder={projectId ? 'Ajouter une tâche : « appeler le client demain »' : 'Ajouter une tâche : « appeler le client demain #dcr »'} value={t} onChange={e => setT(e.target.value)} />{t.trim() && <><QuickHint text={t} projectId={projectId} /><button className="btn sm">Ajouter</button></>}</form>
}
