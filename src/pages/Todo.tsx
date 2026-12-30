import { useState } from 'react'
import { AlarmClock, CalendarCheck, Check, CircleAlert, Clock, CreditCard, DatabaseBackup, ExternalLink, Info, ListPlus, RefreshCw, Reply, Send, ShoppingCart } from 'lucide-react'
import { newId, useApp } from '../ctx'
import { useOpenEvent } from '../parts'
import { IconBtn, Tag, Tick, useDone, when, type Forms } from '../ui'
import { LEVELS, snoozeTo, type Alert, type Level } from '../lib/alerts'
import type { Finding } from '../lib/agents'
import { events, addDays, today } from '../lib/logic'
import { Chase, usePaid } from './Invoices'
import { buyDraft, LEAD, reorder } from '../lib/amazon'
import { published } from '../lib/social'
import type { Money } from '../types'
import { ghOf } from '../bits'

const LEVEL_ICON = { urgent: CircleAlert, soon: Clock, info: Info }
export type Line = { key: string; level: Level; title: string; why?: string; due?: string; projectId?: string; page: Finding['page']; event?: string; to?: string }
export const lineOf = (a: Alert): Line => ({ key: a.key, level: a.level, title: a.text, due: a.date, projectId: a.projectId, page: a.page, event: a.event })
/** Page où traiter une ligne */
export const routeOf = (a: Pick<Line, 'projectId' | 'page' | 'to'>) => a.to ? a.to : a.projectId ? `projet/${a.projectId}${a.page === 'modifier' ? '' : '/' + a.page}` : a.page === 'acces' ? 'coffre' : a.page === 'societe' ? 'societes' : a.page === 'calendrier' ? 'calendrier' : a.page === 'argent' ? 'argent' : a.page === 'contacts' ? 'mail' : 'taches'
export function useAddFinding() {
  const { data, save, project } = useApp(), has = (f: Line) => f.key.startsWith('t') && data.tasks.some(t => 't' + t.id === f.key) || data.tasks.some(t => !t.done && t.from === f.key)
  return { has, add: (f: Line, quiet?: boolean) => { if (!has(f)) save('tasks', { id: newId(), title: f.title, note: f.why || undefined, from: f.key, projectId: project(f.projectId)?.id, due: f.due, high: f.level === 'urgent' || undefined, done: false, createdAt: new Date().toISOString() }, quiet ? undefined : 'Tâche ajoutée') } }
}

/** La même liste partout : chaque ligne se règle sur place, par l'action qui la fait disparaître */
export function TodoList({ list, forms, max = 50, tag = true }: { list: Line[]; forms: Forms; max?: number; tag?: boolean }) {
  const { data, go, patch, apply, project, toast, testSites, testing, access } = useApp(), done = useDone(), paid = usePaid(), add = useAddFinding(), now = today(), open = useOpenEvent(forms), [chase, setChase] = useState<Money | null>(null), [all, setAll] = useState(false), ev = events(data, now, addDays(now, 45))
  const shown = list.slice(0, all ? 200 : max)
  const main = (f: Line) => {
    const id = f.event?.slice(1) ?? '', m = f.event?.startsWith('f') && data.money.find(x => x.id === id), p = project(f.projectId), run = p && ghOf(data.sync, p)?.github?.run
    if (m) return m.kind === 'income' ? <><button className="btn ghost sm" onClick={() => setChase(m)}><Send size={15} aria-hidden />Relancer</button><button className="btn ghost sm" onClick={() => paid(m)}><Check size={15} aria-hidden />Encaissé</button></> : <button className="btn ghost sm" onClick={() => paid(m)}><CreditCard size={15} aria-hidden />Payé</button>
    if (f.event?.startsWith('b') && data.items.some(i => i.id === id)) return <button className="btn ghost sm" onClick={() => patch('items', id, { backup: now }, 'Sauvegarde notée aujourd’hui')}><DatabaseBackup size={15} aria-hidden />C’est fait</button>
    if (f.event?.startsWith('w')) return <button className="btn ghost sm" onClick={() => go('mail/suivi')}><Reply size={15} aria-hidden />{f.title.startsWith('Relancer') ? 'Relancer' : 'Répondre'}</button>
    if (f.event?.startsWith('p') && data.items.some(i => i.id === id && i.type === 'post')) return <button className="btn ghost sm" onClick={() => apply(published(data.items.find(i => i.id === id)!, data.items, now), 'Publication notée')}><CalendarCheck size={15} aria-hidden />Publiée</button>
    if (/^(dn|pg|ssl)/.test(f.key) && p) return <button className="btn ghost sm" disabled={testing.includes(p.id)} onClick={() => testSites([p.id])}><RefreshCw size={15} aria-hidden />{testing.includes(p.id) ? 'Test…' : 'Tester'}</button>
    const o = f.page === 'amazon' && data.items.find(i => i.type === 'offre' && f.key.endsWith(i.id)), n = o ? reorder(o, data.items) : 0
    if (o && n) return <button className="btn ghost sm" onClick={() => forms.add('achat', buyDraft(o, data.items, now, addDays(now, o.lead ?? LEAD)))}><ShoppingCart size={15} aria-hidden />Commander</button>
    const out = f.key.startsWith('li') ? ['https://dashboard.stripe.com/disputes', 'Répondre'] : f.key.startsWith('ci') && run?.url ? [run.url, 'Voir l’erreur'] : null
    return out && <a className="btn ghost sm" href={out[0]} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} aria-hidden />{out[1]}</a>
  }
  return <><ul className="mini todo">{shown.map(f => { const I = LEVEL_ICON[f.level], tk = data.tasks.find(t => 't' + t.id === f.key) ?? data.tasks.find(t => !t.done && t.from === f.key), dl = data.deadlines.find(t => 'd' + t.id === f.key), e = f.event && ev.find(x => x.key === f.event), p = project(f.projectId), act = !tk && !dl && main(f); return <li key={f.key} className={'al ' + f.level}>
    {tk || dl ? <Tick label={'Terminer ' + f.title} onClick={() => tk ? done.task(tk) : done.deadline(dl!)} /> : <I size={20} aria-hidden />}
    <button className="grow" onClick={() => e ? open(e) : go(routeOf(f))}><span className="sr">{LEVELS[f.level]} : </span>{f.title}<small>{f.why && <span className="why0">{f.why}</span>}{f.due && <span className={f.due < now ? 'err' : ''}>{when(f.due)}</span>}</small></button>
    {tag && (f.projectId || f.key[0] !== 'q') && <Tag id={f.projectId} />}<span className="tacts">{act}{p && access(p.id).mine && f.key[0] !== 't' && f.key[0] !== 'd' && <IconBtn icon={AlarmClock} label={'Reporter : ' + f.title} onClick={() => { const to = snoozeTo({ date: f.due }, now); patch('projects', p.id, { snooze: { ...Object.fromEntries(Object.entries(p.snooze ?? {}).filter(x => x[1] > now)), [f.key]: to } }); toast(`Reporté, retour ${when(to)}`, false, () => patch('projects', p.id, { snooze: p.snooze })) }} />}{!tk && !dl && <IconBtn icon={ListPlus} label={'Ajouter aux tâches : ' + f.title} onClick={() => add.add(f)} />}</span></li> })}</ul>
    {list.length > max && !all && <button className="link" onClick={() => setAll(true)}>{list.length - max > 1 ? `Voir les ${list.length - max} autres` : 'Voir la dernière'}</button>}{chase && <Chase m={chase} onClose={() => setChase(null)} />}</>
}
