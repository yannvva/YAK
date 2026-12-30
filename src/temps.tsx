import { useEffect, useState, useSyncExternalStore } from 'react'
import { Pause, Play, Timer, X } from 'lucide-react'
import { useApp } from './ctx'
import { IconBtn, when } from './ui'
import { addTime, hm, spentOn, toMin } from './lib/mesure'
import { iso, today } from './lib/logic'
import type { Task } from './types'

/** Chrono d'une tâche : gardé dans ce navigateur, un seul à la fois */
type Run = { id: string; at: number }
const KEY = 'yak-chrono', subs = new Set<() => void>(); let raw: string | null = null
const get = () => { try { return localStorage.getItem(KEY) } catch { return raw } }, put = (r: Run | null) => { raw = r && JSON.stringify(r); try { raw ? localStorage.setItem(KEY, raw) : localStorage.removeItem(KEY) } catch { /* gardé pour cette visite */ } subs.forEach(f => f()) }
const listen = (f: () => void) => { const h = (e: StorageEvent) => { if (e.key === KEY) f() }; subs.add(f); addEventListener('storage', h); return () => { subs.delete(f); removeEventListener('storage', h) } }
const read = (s: string | null): Run | null => { try { const r = JSON.parse(s ?? 'null'); return r && typeof r.id === 'string' && r.at > 0 && r.at <= Date.now() + 6e4 ? r : null } catch { return null } }
export function useChrono() {
  const { data, patch, toast } = useApp(), run = read(useSyncExternalStore(listen, get)), task = run ? data.tasks.find(t => t.id === run.id) : undefined
  const stop = () => {
    if (!run) return; put(null); const min = Math.round((Date.now() - run.at) / 6e4), t = data.tasks.find(x => x.id === run.id); if (!t) return
    if (min < 1) return toast('Moins d’une minute : rien n’est noté'); if (min > 600) return toast(`Chrono resté allumé ${hm(min)}. Rien n’est noté : écris le vrai temps dans la tâche.`, true)
    patch('tasks', t.id, { time: addTime(t, iso(new Date(run.at)), min) }, `${hm(min)} sur « ${t.title.slice(0, 40)} »`)
  }
  return { run, task, stop, start: (id: string) => { stop(); put({ id, at: Date.now() }) }, drop: () => put(null) }
}
const Clock = ({ at }: { at: number }) => { const [, tick] = useState(0); useEffect(() => { const i = setInterval(() => tick(n => n + 1), 10_000); return () => clearInterval(i) }, []); return <>{hm(Math.max(0, Math.floor((Date.now() - at) / 6e4)))}</> }
/** En haut de l'écran, tant que le chrono tourne */
export function ChronoPill() { const c = useChrono(); if (!c.run || !c.task) return null; return <button className="pulse chrono" title={`Arrêter et noter le temps : ${c.task.title}`} onClick={c.stop}><Pause size={15} aria-hidden /><span className="sr">Arrêter le chrono de {c.task.title}, </span><b><Clock at={c.run.at} /></b><span>{c.task.title}</span></button> }
/** Temps passé, dans la fiche d'une tâche */
export function TimeBox({ t }: { t: Task }) {
  const { patch, toast } = useApp(), c = useChrono(), on = c.run?.id === t.id, [v, setV] = useState(''), sum = spentOn(t), add = (m: number) => patch('tasks', t.id, { time: addTime(t, today(), m) }, `${hm(m)} noté${m > 1 ? 's' : ''}`)
  return <section className="tbox" aria-label="Temps passé"><header><span>Temps passé</span><b>{sum ? hm(sum) : 'Aucun'}</b>{!t.done && <button className="btn ghost sm" onClick={() => on ? c.stop() : c.start(t.id)}>{on ? <Pause size={15} aria-hidden /> : <Play size={15} aria-hidden />}{on ? <>Arrêter, <Clock at={c.run!.at} /></> : 'Chrono'}</button>}</header>
    <div className="chips">{([['+ 15 min', 15], ['+ 30 min', 30], ['+ 1 h', 60]] as const).map(([l, m]) => <button key={m} className="chip sm" onClick={() => add(m)}>{l}</button>)}<form onSubmit={e => { e.preventDefault(); const m = toMin(v); if (!m) return toast('Écris par exemple 1h30 ou 45', true); add(m); setV('') }}><input aria-label="Ajouter du temps" placeholder="1h30" value={v} onChange={e => setV(e.target.value)} />{v.trim() && <button className="btn sm">Ajouter</button>}</form></div>
    {!!t.time?.length && <ul>{[...t.time].reverse().slice(0, 6).map(([d, m]) => <li key={d}><span>{when(d)}</span><b>{hm(m)}</b><IconBtn icon={X} label={`Retirer ${hm(m)} du ${when(d)}`} onClick={() => { const l = t.time!.filter(x => x[0] !== d); patch('tasks', t.id, { time: l.length ? l : undefined }, 'Temps retiré') }} /></li>)}</ul>}</section>
}
export const TimeBit = ({ t }: { t: Task }) => { const n = spentOn(t); return n ? <span className="bit" title="Temps passé"><Timer size={14} aria-hidden /><span className="sr">Temps passé : </span>{hm(n)}</span> : null }
