import { useState, type FormEvent } from 'react'
import { Search, ArrowRight, MessageCircle, X } from 'lucide-react'
import { useApp } from '../ctx'
import { IconBtn } from '../ui'
import { reply, type Reply } from '../lib/answer'
import { lookupAll } from '../lib/context'
import { today } from '../lib/logic'
import { ActCard, useRunAct } from '../bits'
import { Rich } from '../rich'

/** Une question, une réponse calculée tout de suite sur tes données. Aucun appel à une IA, donc gratuit. */
export function AskBar({ pid, ideas }: { pid?: string; ideas: string[] }) {
  const { data: all, own, go, setAttach } = useApp(), data = pid ? all : { ...all, money: own.money }, run = useRunAct(), [q, setQ] = useState(''), [r, setR] = useState<{ q: string; a: Reply | null; found: { title: string; page: string }[] } | null>(null), [done, setDone] = useState<number[]>([])
  const ask = (text: string) => { const t = text.trim(); if (!t) return; const a = reply(t, data, today(), pid); if (a?.open) { setQ(''); return go(a.open) } setR({ q: t, a, found: a ? a.links : lookupAll(data, t, pid).slice(0, 5) }); setDone([]); setQ('') }
  return <section className="card askyak" aria-label="Demander à YAK"><form onSubmit={(e: FormEvent) => { e.preventDefault(); ask(q) }}><Search size={20} aria-hidden /><input aria-label="Demander à YAK" placeholder={pid ? 'Demande à YAK, sur ce dossier' : 'Demande à YAK : qui me doit de l’argent ?'} value={q} onChange={e => setQ(e.target.value)} />{q.trim() ? <button className="btn sm">Demander</button> : r && <IconBtn icon={X} label="Fermer la réponse" onClick={() => setR(null)} />}</form>
    {!r ? <div className="chips">{ideas.map(i => <button key={i} className="chip sm" onClick={() => ask(i)}>{i}</button>)}</div> : <div className="ayans" aria-live="polite"><p className="quiet">{r.q}</p>{r.a ? <Rich text={r.a.text.replace(/^• /gm, '- ')} /> : <p className="pre">{r.found.length ? 'Je n’ai pas de réponse calculée, mais voici ce que contiennent tes dossiers :' : 'Je ne trouve rien à ce sujet dans tes dossiers.'}</p>}{r.a?.acts.map((a, i) => <ActCard key={newKey(r.q, i)} a={{ ...a, done: done.includes(i) }} onRun={() => { if (run(a, pid)) setDone(l => [...l, i]) }} />)}
      <div className="chips">{r.found.map(f => <button key={f.title + f.page} className="chip sm" onClick={() => go(f.page)}>{f.title.length > 44 ? f.title.slice(0, 43) + '…' : f.title}<ArrowRight size={14} aria-hidden /></button>)}<button className="chip sm" onClick={() => { setAttach({ title: 'Réponse de YAK', text: r.a?.text ?? r.q, ask: r.q }); go(pid ? `projet/${pid}/assistant` : 'agents') }}><MessageCircle size={14} aria-hidden />Continuer avec un agent</button></div></div>}</section>
}
const newKey = (q: string, i: number) => `${q}${i}`
