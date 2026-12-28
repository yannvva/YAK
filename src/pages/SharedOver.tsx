import { ArrowRight } from 'lucide-react'
import { useApp } from '../ctx'
import { Empty, eur, type Forms } from '../ui'
import { TodoList, lineOf, type Line } from './Todo'
import { RUBS, rubOf, type Rub } from '../lib/team'
import { alerts } from '../lib/alerts'
import { addDays, events, today } from '../lib/logic'
import { openBills, sumOf } from '../lib/invoice'
import { AskBar } from './Ask'
import type { Page, Project } from '../types'

/** Accueil d'un dossier reçu : seulement ce qui est partagé */
export function SharedOverview({ p, forms, to }: { p: Project; forms: Forms; to(x: Page): void }) {
  const { data, access } = useApp(), a = access(p.id), now = today(), parts = a.parts ?? [], count = (r: Rub) => r === 'site' ? 0 : (['tasks', 'deadlines', 'notes', 'docs', 'contacts', 'money', 'items'] as const).reduce((n, c) => n + (data[c] as { projectId?: string; type?: string; done?: boolean }[]).filter(x => x.projectId === p.id && !x.done && rubOf(c, x) === r).length, 0)
  const al = alerts(data, now).filter(x => x.projectId === p.id && x.level !== 'info'), seen = new Set(al.map(x => x.key)), list: Line[] = [...al.map(lineOf), ...events(data, now, addDays(now, 60)).filter(e => e.projectId === p.id && e.kind !== 'payment' && !e.later && !seen.has(e.key)).map((e): Line => ({ key: e.key, level: 'info', title: e.title, due: e.date, projectId: p.id, page: 'calendrier', event: e.key })), ...data.tasks.filter(t => t.projectId === p.id && !t.done && !t.due).map((t): Line => ({ key: 't' + t.id, level: 'info', title: t.title, projectId: p.id, page: 'taches' }))]
  const c = data.checks.find(x => x.id === p.id), due = sumOf(openBills(data, 'income', p.id))
  const line = (r: Rub) => r === 'site' ? c ? c.ok ? 'En ligne' : 'En panne' : 'Pas encore testé' : r === 'argent' && due ? `${eur(due)} à encaisser` : count(r) ? `${count(r)} élément${count(r) > 1 ? 's' : ''}` : 'Vide'
  return <div className="grid12 over"><section className="card s8"><header><h2>À faire</h2>{a.edit && parts.includes('taches') && <button className="link" onClick={() => forms.add('tasks', { projectId: p.id })}>Ajouter une tâche</button>}</header>{list.length ? <TodoList list={list} forms={forms} max={8} tag={false} /> : <Empty>Rien d’urgent ni de prévu dans ce dossier.</Empty>}</section>
    <section className="card s4"><header><h2>Dans ce dossier</h2></header><ul className="mini">{parts.map(r => <li key={r}><button className="grow" onClick={() => to(RUBS[r].pages[0])}>{RUBS[r].label}<small>{line(r)}</small></button><ArrowRight size={16} aria-hidden /></li>)}</ul></section>
    <div className="s12"><AskBar pid={p.id} ideas={[`Où en est ${p.name} ?`, ...(parts.includes('chantiers') ? ['Où en sont les chantiers ?'] : []), ...(parts.includes('argent') ? ['Qui doit de l’argent ?'] : []), 'Que reste-t-il à faire ?']} /></div></div>
}
