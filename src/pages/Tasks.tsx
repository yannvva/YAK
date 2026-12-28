import { useEffect, useMemo, useRef, useState } from 'react'
import { ArrowRight, Bot, CalendarDays, Check, CheckCheck, CircleCheck, Flag, FolderInput, Hourglass, ListChecks, Pencil, Plus, Repeat, Send, Text, Trash2, UserRound, X } from 'lucide-react'
import { newId, useApp } from '../ctx'
import { AppIcon, Board } from '../parts'
import { day, Empty, IconBtn, Modal, ProjectSelect, Segment, Steps, Tag, Tick, useDone, useFilter, useKept, useMedia, when, type Forms } from '../ui'
import { TASK_REPEAT, type Step, type Task, type TaskRepeat } from '../types'
import { quickTask } from '../lib/quick'
import { BUCKETS, bucketOf, byUrgency, donePart, duePart, loops, nextMonday, stateOf, statePart, TASK_STATES, type Bucket, type State } from '../lib/tasks'
import { addDays, ago, iso, today } from '../lib/logic'
import { peopleOf } from '../lib/team'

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
/** Ajout direct dans un groupe : la date ou le projet du groupe est déjà rempli */
function AddHere({ base, label }: { base: Partial<Task>; label: string }) {
  const [on, setOn] = useState(false), [t, setT] = useState(''), add = useQuickAdd(), box = useRef<HTMLInputElement>(null)
  useEffect(() => { if (on) box.current?.focus() }, [on])
  if (!on) return <button className="addhere" aria-label={`Ajouter une tâche : ${label}`} onClick={() => setOn(true)}><Plus size={16} aria-hidden />Ajouter</button>
  return <form className="addhere open" onSubmit={e => { e.preventDefault(); if (add(t, base)) setT('') }}><Plus size={16} aria-hidden /><input ref={box} aria-label={`Nouvelle tâche : ${label}`} placeholder="Écris puis Entrée" value={t} onChange={e => setT(e.target.value)} onBlur={() => { if (!t.trim()) setOn(false) }} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); setT(''); setOn(false) } }} />{t.trim() && <button className="btn sm">Ajouter</button>}</form>
}

export const TaskBits = ({ t }: { t: Task }) => <>{t.who && <span className="bit"><UserRound size={14} aria-hidden /><span className="sr">Pour </span>{t.who}</span>}{t.wait !== undefined && !t.done && <span className="bit"><Hourglass size={14} aria-hidden />{t.wait ? `Attend ${t.wait}` : 'En attente'}</span>}{!!t.steps?.length && <span className="bit" title="Étapes faites"><ListChecks size={15} aria-hidden /><span className="sr">Étapes : </span>{t.steps.filter(s => s.ok).length} sur {t.steps.length}</span>}{loops(t) && <span className="bit" title={TASK_REPEAT[t.repeat!]}><Repeat size={14} aria-hidden /><span className="sr">{TASK_REPEAT[t.repeat!]}</span></span>}</>

const LATER = (now: string) => ([['Aujourd’hui', now], ['Demain', addDays(now, 1)], ['Lundi prochain', nextMonday(now)], ['Dans une semaine', addDays(now, 7)], ['Dans un mois', addDays(now, 30)]] as [string, string][]).filter((x, i, l) => l.findIndex(y => y[1] === x[1]) === i)
/** Liste native qui sert de bouton : la date s'affiche, le choix la change */
function DuePick({ t, onSet }: { t: Task; onSet(due?: string): void }) {
  const now = today()
  return <label className={'duepick' + (t.due && t.due < now ? ' err' : t.due === now ? ' now' : t.due ? '' : ' none')}><CalendarDays size={15} aria-hidden /><span aria-hidden>{t.due ? when(t.due) : 'Dater'}</span><select aria-label={`Date de ${t.title} : ${t.due ? when(t.due) : 'aucune'}`} value="" onChange={e => onSet(e.target.value === '-' ? undefined : e.target.value)}><option value="" disabled>Reporter à</option>{LATER(now).map(([l, d]) => <option key={l} value={d}>{l}</option>)}{t.due && !loops(t) && <option value="-">Sans date</option>}</select></label>
}

/** Messages sous une tâche, entre les personnes du dossier */
function Talk({ t }: { t: Task }) {
  const { data, team, access, save, remove } = useApp(), [text, setText] = useState(''), l = data.comments.filter(m => m.on === t.id).sort((a, b) => a.createdAt.localeCompare(b.createdAt)), a = access(t.projectId), me = team?.me; if (!me || !l.length && !a.edit) return null
  const send = () => { const s = text.trim(); if (!s) return; save('comments', { id: newId(), on: t.id, projectId: t.projectId, text: s, by: me.name || me.email, byId: me.id, createdAt: new Date().toISOString() }); setText('') }
  return <section className="talk" aria-label="Messages"><h3>Messages{l.length > 0 && ` (${l.length})`}</h3>{l.length > 0 && <ul>{l.map(m => { const mine = m.byId === me.id; return <li key={m.id} className={mine ? 'mine' : ''}><small><b>{mine ? 'Toi' : m.by || 'Quelqu’un'}</b> {ago(m.createdAt)}</small><p>{m.text}</p>{a.edit && (mine || a.mine) && <IconBtn icon={X} label={`Supprimer le message : ${m.text.slice(0, 40)}`} onClick={() => remove([['comments', m.id]], 'Message supprimé')} />}</li> })}</ul>}
    {a.edit && <form onSubmit={e => { e.preventDefault(); send() }}><textarea rows={1} aria-label="Écrire un message" placeholder="Écrire un message" value={text} maxLength={4000} onChange={e => setText(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} /><button className="icon" aria-label="Envoyer le message" disabled={!text.trim()}><Send size={18} /></button></form>}</section>
}
/** Fiche d'une tâche : chaque changement est enregistré tout de suite */
function Detail({ t, onClose, onAsk }: { t: Task; onClose(): void; onAsk(): void }) {
  const { patch, remove, project, team } = useApp(), who = peopleOf(team, t.projectId), now = today(), [title, setTitle] = useState(t.title), [note, setNote] = useState(t.note ?? ''), [wait, setWait] = useState(t.wait ?? ''), set = (p: Partial<Task>, msg?: string) => patch('tasks', t.id, p, msg), s = stateOf(t)
  const [steps, setSteps] = useState<Step[]>(t.steps ?? []), timer = useRef(0), last = useRef<Step[] | null>(null)
  const flush = () => { clearTimeout(timer.current); if (last.current) { const l = last.current.map(x => ({ ...x, t: x.t.trim() })).filter(x => x.t); last.current = null; set({ steps: l.length ? l : undefined }) } }
  // Écrire une étape n'enregistre qu'après une courte pause, et toujours en quittant la fiche
  const later = useRef(flush); later.current = flush; useEffect(() => () => later.current(), [])
  useEffect(() => { if (!last.current) setSteps(t.steps ?? []) }, [t.steps])
  // Titre, note et attente : enregistrés après une pause, à la fermeture et au départ de la page. Un changement venu d'ailleurs est repris si rien n'est en cours de saisie.
  const base = useRef({ title: t.title, note: t.note ?? '', wait: t.wait ?? '' }), form = useRef({ title, note, wait }); form.current = { title, note, wait }
  const write = () => { const f = form.current, b = base.current, part: Partial<Task> = {}; if (f.title.trim() && f.title.trim() !== b.title) part.title = f.title.trim(); if (f.note.trim() !== b.note) part.note = f.note.trim() || undefined; if (t.wait !== undefined && f.wait.trim() !== b.wait) part.wait = f.wait.trim(); if (Object.keys(part).length) { base.current = { title: part.title ?? b.title, note: f.note.trim(), wait: 'wait' in part ? part.wait! : b.wait }; set(part) } }
  const writer = useRef(write); writer.current = write
  useEffect(() => { const x = setTimeout(() => writer.current(), 700); return () => clearTimeout(x) }, [title, note, wait])
  useEffect(() => { const h = () => { writer.current(); later.current() }; addEventListener('pagehide', h); return () => { removeEventListener('pagehide', h); writer.current() } }, [])
  useEffect(() => { const b = base.current, f = form.current; if (t.title !== b.title && f.title.trim() === b.title) { setTitle(t.title); b.title = t.title } if ((t.note ?? '') !== b.note && f.note.trim() === b.note) { setNote(t.note ?? ''); b.note = t.note ?? '' } if ((t.wait ?? '') !== b.wait && f.wait.trim() === b.wait) { setWait(t.wait ?? ''); b.wait = t.wait ?? '' } }, [t.title, t.note, t.wait])
  const p = project(t.projectId)
  return <div className="tdetail" onKeyDown={e => { if (e.key === 'Escape') (document.activeElement as HTMLElement | null)?.blur() }}>
    <div className="dtitle"><Tick on={t.done} label={t.done ? 'Rouvrir la tâche' : 'Terminer la tâche'} onClick={() => { flush(); t.done ? set(statePart(t, 'todo', now), 'Tâche rouverte') : set(donePart(t, now), loops(t) ? 'Fait, la prochaine date est prête' : 'Tâche terminée') }} /><textarea aria-label="Titre" rows={1} value={title} onChange={e => setTitle(e.target.value.replace(/\n/g, ' '))} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} onBlur={() => { if (!title.trim()) setTitle(t.title); else write() }} /></div>
    <Segment label="État" value={s} onChange={v => v !== s && set(statePart(t, v as State, now), v === 'done' ? loops(t) ? 'Fait, la prochaine date est prête' : 'Tâche terminée' : undefined)} options={TASK_STATES} />
    {s === 'wait' && <label className="dfield"><span>J’attends</span><input value={wait} placeholder="Qui ou quoi : le client, un devis…" onChange={e => setWait(e.target.value)} onBlur={write} /></label>}
    <label className="dfield"><span>Pour le</span><input type="date" value={t.due ?? ''} onChange={e => { if (!e.target.value || e.target.value >= '2000') set(duePart(t, e.target.value || undefined)) }} /></label>
    <div className="chips dchips">{LATER(now).slice(0, 4).map(([l, d]) => <button key={l} className="chip sm" aria-pressed={t.due === d} onClick={() => set(duePart(t, d))}>{l}</button>)}{t.due && !loops(t) && <button className="chip sm" onClick={() => set(duePart(t))}>Sans date</button>}</div>
    <div className="dfield"><span>Projet</span><ProjectSelect value={t.projectId ?? ''} onChange={v => set({ projectId: v || undefined })} /></div>
    {(who.length > 1 || t.whoId) && <label className="dfield"><span>Confiée à</span><select value={t.whoId ?? ''} onChange={e => { const p = who.find(x => x.id === e.target.value); set({ whoId: p?.id, who: p?.name }, p ? `Confiée à ${p.name}` : 'Plus confiée à personne') }}><option value="">Personne</option>{who.map(x => <option key={x.id} value={x.id}>{x.id === team?.me.id ? `${x.name} (moi)` : x.name}</option>)}{t.whoId && !who.some(x => x.id === t.whoId) && <option value={t.whoId}>{t.who} (sans accès)</option>}</select></label>}
    <label className="dfield"><span>Répétition</span><select value={t.repeat ?? 'none'} onChange={e => { const r = e.target.value as TaskRepeat; set(r === 'none' ? { repeat: undefined, anchor: undefined } : { repeat: r, due: t.due ?? now, anchor: t.due ?? now }) }}>{Object.entries(TASK_REPEAT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></label>
    <label className="switch"><input type="checkbox" role="switch" checked={!!t.high} onChange={e => set({ high: e.target.checked })} />Prioritaire</label>
    <Steps value={steps} onChange={l => { setSteps(l); last.current = l; clearTimeout(timer.current); timer.current = window.setTimeout(() => later.current(), 500) }} />
    <label className="dnote"><span>Notes</span><textarea rows={4} value={note} placeholder="Contexte, numéro, lien…" onChange={e => setNote(e.target.value)} onBlur={write} /></label>
    <Talk t={t} />
    <footer className="dfoot"><button className="btn ghost sm" onClick={onAsk}><Bot size={16} />{p ? `Demander à l’expert de ${p.name}` : 'Demander à un agent'}</button><IconBtn icon={Trash2} label="Supprimer la tâche" danger onClick={() => { last.current = null; onClose(); remove([['tasks', t.id]], 'Tâche supprimée') }} /></footer>
    <small className="quiet">Créée le {day(iso(new Date(t.createdAt)))}{t.doneAt && t.done && `, terminée le ${day(iso(new Date(t.doneAt)))}`}{'\u00a0'}: tout s’enregistre seul.</small></div>
}

type View = 'date' | 'projet' | 'tableau' | 'faites'
const VIEWS: Record<View, string> = { date: 'Par date', projet: 'Par projet', tableau: 'Tableau', faites: 'Terminées' }
type Group = { key: string; label: React.ReactNode; name: string; rows: Task[]; base?: Partial<Task>; late?: boolean; action?: React.ReactNode }

export function TasksPage({ forms }: { forms: Forms }) {
  const { data } = useApp(), now = today(), l = data.tasks.filter(t => !t.done), n = (b: Bucket) => l.filter(t => bucketOf(t, now) === b).length, week = data.tasks.filter(t => t.done && t.doneAt && t.doneAt.slice(0, 10) > addDays(now, -7)).length, late = n('late')
  return <><header className="page"><div><h1>Tâches</h1><p className="lead">{l.length ? <>{late > 0 && <span className="err">{late} en retard, </span>}{n('today') || 'rien'} aujourd’hui, {l.length} ouverte{l.length > 1 ? 's' : ''}</> : 'Tout est fait'}{week > 0 && `, ${week} terminée${week > 1 ? 's' : ''} en 7 jours`}.</p></div><button className="btn" onClick={() => forms.add('tasks')}><Plus size={17} />Nouvelle tâche</button></header><TaskBoard forms={forms} /></>
}
export function TaskBoard({ forms, projectId }: { forms: Forms; projectId?: string }) {
  const { data, patch, apply, toast, team, remove, project, go, setAttach } = useApp(), now = today(), done = useDone(), f = useFilter('Chercher une tâche'), wide = useMedia('(min-width:1240px)')
  const [kept, setKept] = useKept<View>('yvpro-taches', 'date', Object.keys(VIEWS)), view = projectId && kept === 'projet' ? 'date' : kept, [high, setHigh] = useState(false), [me, setMe] = useState(false), [open, setOpen] = useState(''), [pick, setPick] = useState<Set<string> | null>(null), [shut, setShut] = useState<Set<string>>(new Set()), [cap, setCap] = useState(50)
  const all = useMemo(() => data.tasks.filter(t => !projectId || t.projectId === projectId), [data.tasks, projectId])
  const hit = all.filter(t => (!high || t.high) && (!me || t.whoId === team?.me.id) && f.test(t.projectId, t.title, t.note, t.wait, ...(t.steps ?? []).map(s => s.t))), live = hit.filter(t => !t.done).sort(byUrgency), over = hit.filter(t => t.done).sort((a, b) => (b.doneAt ?? '').localeCompare(a.doneAt ?? '')), cur = data.tasks.find(t => t.id === open), nHigh = all.filter(t => t.high && !t.done).length, nMe = team ? all.filter(t => t.whoId === team.me.id && !t.done).length : 0
  /** Plusieurs tâches d'un coup, avec un seul « Annuler » */
  const many = (l: Task[], part: (t: Task) => Partial<Task>, msg: (n: number) => string) => {
    if (l.length) apply(l.map(t => ({ c: 'tasks', id: t.id, part: part(t) })), msg(l.length)); setPick(null)
  }
  const pl = (n: number) => `${n} tâche${n > 1 ? 's' : ''}`, s = (n: number) => n > 1 ? 's' : ''
  const move = (t: Task, c: string) => c === 'done' ? done.task(t) : patch('tasks', t.id, statePart(t, c as State, now), `${t.title.length > 30 ? 'Tâche' : `« ${t.title} »`} : ${TASK_STATES[c as State].toLowerCase()}`)
  const ask = (t: Task) => { setOpen(''); setAttach({ title: t.title, text: [`Tâche : ${t.title}`, t.due && `Pour le ${t.due}`, t.wait && `En attente de : ${t.wait}`, t.steps?.length && `Étapes :\n${t.steps.map(x => `- ${x.t}${x.ok ? ' (fait)' : ''}`).join('\n')}`, t.note].filter(Boolean).join('\n'), ask: 'Aide-moi à faire cette tâche : propose un plan court et la première action.' }); go(project(t.projectId) ? `projet/${t.projectId}/assistant` : 'agents') }

  const groups: Group[] = view === 'projet'
    ? [...data.projects].sort((a, b) => a.name.localeCompare(b.name)).map((p): Group => ({ key: p.id, name: p.name, label: <button onClick={() => go(`projet/${p.id}/taches`)}><AppIcon p={p} size={24} />{p.name}</button>, rows: live.filter(t => t.projectId === p.id), base: { projectId: p.id } })).concat({ key: '-', name: 'Sans projet', label: 'Sans projet', rows: live.filter(t => !project(t.projectId)), base: {} })
    : view === 'faites' ? ([['Aujourd’hui', (t: Task) => iso(new Date(t.doneAt!)) === now], ['7 derniers jours', (t: Task) => iso(new Date(t.doneAt!)) < now && iso(new Date(t.doneAt!)) > addDays(now, -7)], ['Avant', (t: Task) => iso(new Date(t.doneAt!)) <= addDays(now, -7)]] as const).map(([l, test]) => ({ key: l, name: l, label: l, rows: over.slice(0, cap).filter(t => t.doneAt ? test(t) : l === 'Avant') }))
    : (Object.keys(BUCKETS) as Bucket[]).map(b => ({ key: b, name: BUCKETS[b], label: BUCKETS[b], late: b === 'late', rows: live.filter(t => bucketOf(t, now) === b), base: b === 'today' ? { due: now, projectId } : b === 'tomorrow' ? { due: addDays(now, 1), projectId } : b === 'none' ? { projectId } : undefined,
      action: b === 'late' ? <button className="link" onClick={() => many(live.filter(t => bucketOf(t, now) === 'late'), t => ({ due: now, ...(loops(t) && { anchor: t.anchor ?? t.due }) }), n => `${pl(n)} reportée${s(n)} à aujourd’hui`)}>Tout reporter à aujourd’hui</button> : undefined }))
  // « Aujourd'hui » reste affiché même vide : c'est là qu'on ajoute
  const shown = groups.filter(g => g.rows.length || g.key === 'today' && !f.on && !high && !me), visible = shown.flatMap(g => shut.has(g.key) ? [] : g.rows), chosen = pick ? all.filter(t => pick.has(t.id)) : []
  const flip = (id: string) => setPick(o => { const n = new Set(o); if (!n.delete(id)) n.add(id); return n })

  const row = (t: Task) => <li key={t.id} className={'trow' + (t.done ? ' done' : '') + (open === t.id ? ' on' : '')} draggable={!pick && !t.done} onDragStart={e => { e.dataTransfer.setData('text/plain', t.id); e.dataTransfer.effectAllowed = 'move' }}>
    {pick ? <input type="checkbox" aria-label={'Sélectionner ' + t.title} checked={pick.has(t.id)} onChange={() => flip(t.id)} /> : <Tick on={t.done} label={(t.done ? 'Rouvrir ' : 'Terminer ') + t.title} onClick={() => done.task(t)} />}
    <button className="tmain" aria-expanded={pick ? undefined : open === t.id} onClick={() => pick ? flip(t.id) : setOpen(open === t.id ? '' : t.id)}><span className="tt">{t.title}</span><span className="tsub">{t.doing && !t.done && t.wait === undefined && <span className="bit go">En cours</span>}<TaskBits t={t} />{t.note && <span className="bit tn"><Text size={14} aria-hidden /><span>{t.note}</span></span>}</span></button>
    {!projectId && view !== 'projet' && <Tag id={t.projectId} />}{t.done ? <time>{t.doneAt ? day(iso(new Date(t.doneAt))) : ''}</time> : <><DuePick t={t} onSet={d => patch('tasks', t.id, duePart(t, d), d ? `Reportée : ${when(d)}` : 'Date retirée')} /><button className={t.high ? 'icon flag on' : 'icon flag'} aria-pressed={!!t.high} aria-label={'Prioritaire : ' + t.title} title={t.high ? 'Retirer la priorité' : 'Rendre prioritaire'} onClick={() => patch('tasks', t.id, { high: !t.high })}><Flag size={17} /></button></>}</li>
  const detail = cur && <Detail key={cur.id} t={cur} onClose={() => setOpen('')} onAsk={() => ask(cur)} />, side = wide && view !== 'tableau'
  return <div className="tasks"><QuickAdd projectId={projectId} />
    <div className="tools tbar"><Segment label="Affichage" value={view} onChange={v => { setKept(v as View); setPick(null); setOpen('') }} options={Object.fromEntries(Object.entries(VIEWS).filter(([k]) => !projectId || k !== 'projet'))} />
      <span className="btns">{nHigh > 0 && <button className="chip" aria-pressed={high} onClick={() => setHigh(!high)}><Flag size={15} aria-hidden />Prioritaires {nHigh}</button>}{(nMe > 0 || me) && <button className="chip" aria-pressed={me} onClick={() => setMe(!me)}><UserRound size={15} aria-hidden />À moi {nMe}</button>}{!projectId && f.node}{view !== 'tableau' && all.length > 1 && <button className="btn ghost" onClick={() => setPick(pick ? null : new Set())}>{pick ? <X size={16} /> : <CheckCheck size={16} />}{pick ? 'Annuler' : 'Sélectionner'}</button>}{projectId && <button className="btn ghost" onClick={() => forms.add('tasks', { projectId })}>Tâche détaillée</button>}</span></div>
    {pick && <div className="pickbar card" role="group" aria-label="Actions sur la sélection"><b>{pick.size ? `${pl(pick.size)} sélectionnée${s(pick.size)}` : 'Coche des tâches'}</b><button className="link" onClick={() => setPick(new Set(pick.size === visible.length ? [] : visible.map(t => t.id)))}>{pick.size === visible.length && pick.size ? 'Tout décocher' : 'Tout cocher'}</button>
      <span className="btns">{view !== 'faites' && <><button className="btn sm" disabled={!pick.size} onClick={() => many(chosen, t => donePart(t, now), n => `${pl(n)} terminée${s(n)}`)}><Check size={16} />Terminer</button>
        <label className="btn ghost sm psel"><CalendarDays size={16} aria-hidden />Reporter<select aria-label="Reporter la sélection" disabled={!pick.size} value="" onChange={e => { const d = e.target.value === '-' ? undefined : e.target.value; many(chosen, t => duePart(t, d), n => d ? `${pl(n)} : ${when(d)}` : `${pl(n)} sans date`) }}><option value="" disabled>Reporter à</option>{LATER(now).map(([l, d]) => <option key={l} value={d}>{l}</option>)}<option value="-">Sans date</option></select></label>
        <button className="btn ghost sm" disabled={!pick.size} onClick={() => { const on = !chosen.every(t => t.high); many(chosen, () => ({ high: on }), n => on ? `${pl(n)} prioritaire${s(n)}` : `Priorité retirée de ${pl(n)}`) }}><Flag size={16} />Priorité</button></>}
        <label className="btn ghost sm psel"><FolderInput size={16} aria-hidden />Déplacer<select aria-label="Déplacer la sélection vers un projet" disabled={!pick.size} value="" onChange={e => { const id = e.target.value === '-' ? undefined : e.target.value; many(chosen, () => ({ projectId: id }), n => `${pl(n)} vers ${project(id)?.name ?? '« Sans projet »'}`) }}><option value="" disabled>Vers le projet</option>{[...data.projects].sort((a, b) => a.name.localeCompare(b.name)).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}<option value="-">Sans projet</option></select></label>
        <button className="btn ghost sm" disabled={!pick.size} onClick={() => { remove(chosen.map(t => ['tasks', t.id]), `${pl(chosen.length)} supprimée${s(chosen.length)}`); setPick(null) }}><Trash2 size={16} />Supprimer</button></span></div>}
    {!all.length ? <Empty>Écris ta première tâche au-dessus. YAK comprend la date, le projet et la priorité dans ta phrase.</Empty> : (f.on || high || me) && !(view === 'faites' ? over : view === 'tableau' ? hit : live).length ? <Empty action={<button className="btn ghost" onClick={() => { f.clear(); setHigh(false); setMe(false) }}>Effacer le filtre</button>}>Aucune tâche ne correspond.</Empty>
      : view === 'tableau' ? <Board tick={t => done.task(t)} columns={(Object.keys(TASK_STATES) as State[]).map(k => ({ key: k, label: TASK_STATES[k] }))} rows={[...live, ...over.filter(t => (t.doneAt ?? '9') > addDays(now, -30))]} colOf={stateOf} onMove={move} onOpen={t => setOpen(t.id)} nameOf={t => t.title} add={c => forms.add('tasks', { projectId, ...(c === 'doing' && { doing: true }), ...(c === 'wait' && { wait: '' }) })} addIn={['todo', 'doing', 'wait']}
          card={t => <>{t.note && <p className="clamp">{t.note}</p>}<div className="meta">{t.high && !t.done && <span className="pill warn"><Flag size={13} aria-hidden />Prioritaire</span>}{!projectId && <Tag id={t.projectId} />}{t.due && !t.done && <time className={t.due < now ? 'err' : ''}>{when(t.due)}</time>}<TaskBits t={t} /></div></>} />
      : <div className={side && detail ? 'twork split' : 'twork'}><div className="tlist">{shown.length ? shown.map(g => <section key={g.key} className="tgroup card" aria-label={g.name} onDragOver={g.base ? e => { e.preventDefault(); e.currentTarget.classList.add('over') } : undefined} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) e.currentTarget.classList.remove('over') }} onDrop={g.base ? e => { e.preventDefault(); e.currentTarget.classList.remove('over'); const t = all.find(x => x.id === e.dataTransfer.getData('text/plain')); if (!t || g.rows.includes(t)) return; if (view === 'projet') patch('tasks', t.id, { projectId: g.base!.projectId }, `Déplacée vers ${g.name}`); else if (!g.base!.due && loops(t)) toast('Une tâche qui se répète garde une date. Retire d’abord la répétition.', true); else patch('tasks', t.id, { ...duePart(t, g.base!.due), wait: undefined }, `Reportée : ${g.name.toLowerCase()}`) } : undefined}>
          <header><h2 className={g.late ? 'err' : ''}>{g.label}</h2><button className="gcount" aria-expanded={!shut.has(g.key)} aria-label={`${g.name}, ${pl(g.rows.length)}`} onClick={() => setShut(o => { const n = new Set(o); if (!n.delete(g.key)) n.add(g.key); return n })}>{g.rows.length}<ArrowRight size={14} aria-hidden /></button>{!pick && g.action}</header>
          {!shut.has(g.key) && <>{g.rows.length ? <ul>{g.rows.map(row)}</ul> : <p className="quiet">Rien de prévu aujourd’hui.</p>}{g.base && !pick && <AddHere base={g.base} label={g.name} />}</>}</section>) : <Empty>{view === 'faites' ? 'Aucune tâche terminée pour l’instant.' : 'Tout est fait. Profites-en.'}</Empty>}{view === 'faites' && over.length > cap && <button className="btn ghost" onClick={() => setCap(cap + 100)}>Voir plus</button>}</div>
        {side && detail && <aside className="card tside" aria-label="Détail de la tâche"><header><h2>Détail</h2><IconBtn icon={X} label="Fermer le détail" onClick={() => setOpen('')} /></header>{detail}</aside>}</div>}
    {!side && detail && <Modal icon={t0(cur)} title="Tâche" sub={project(cur!.projectId)?.name ?? 'Sans projet'} onClose={() => setOpen('')}><div className="body">{detail}</div></Modal>}</div>
}
const t0 = (t?: Task) => t?.done ? CircleCheck : Pencil
