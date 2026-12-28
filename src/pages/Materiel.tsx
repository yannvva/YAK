import { MapPin, Plus, UserRound, Wrench } from 'lucide-react'
import { useApp } from '../ctx'
import { day, Empty, eur, when, type Forms } from '../ui'
import { addDays, today } from '../lib/logic'
import { STATES, type Project } from '../types'

/** Véhicules, outils et machines : où ils sont, qui les a, et le prochain entretien */
export function MaterielPage({ p, forms }: { p: Project; forms: Forms }) {
  const { data, patch, access } = useApp(), now = today(), l = data.items.filter(i => i.type === 'materiel' && i.projectId === p.id).sort((a, b) => +(a.state === 'arret') - +(b.state === 'arret') || a.title.localeCompare(b.title)), live = l.filter(i => i.state !== 'arret'), next = (i: typeof l[number]) => i.every && i.state !== 'arret' ? addDays(i.backup ?? i.createdAt.slice(0, 10), i.every) : undefined
  const add = access(p.id).edit && <button className="btn" onClick={() => forms.add('materiel', { projectId: p.id })}><Plus size={17} />Nouveau matériel</button>
  if (!l.length) return <Empty action={add || undefined}>Note tes véhicules et tes outils : qui les a, la garantie, et YAK te prévient avant l’entretien.</Empty>
  return <><section className="card figures gapb"><div><span>En service</span><b>{live.filter(i => i.state === 'service').length}</b></div><div><span>Prêtés ou sortis</span><b>{live.filter(i => i.state === 'sorti').length}</b></div><div><span>En panne</span><b className={live.some(i => i.state === 'panne') ? 'err' : ''}>{live.filter(i => i.state === 'panne').length}</b></div><div><span>Valeur d’achat</span><b>{eur(live.reduce((n, i) => n + (i.amount ?? 0), 0))}</b></div></section><div className="tools"><span />{add}</div>
    <ul className="rows">{l.map(i => { const n = next(i); return <li key={i.id} className={i.state === 'arret' ? 'done' : ''}><span className="sicon"><Wrench size={18} aria-hidden /></span><button className="main link2" onClick={() => forms.edit('materiel', i)}>{i.title}<small>{[i.category, i.sku].filter(Boolean).join(', ')}</small></button><span className="reach">{i.client && <span><UserRound size={15} aria-hidden />{i.client}</span>}{i.place && <span><MapPin size={15} aria-hidden />{i.place}</span>}</span>{n && <time className={n < now ? 'err' : ''} title={`Entretien le ${day(n)}`}>Entretien {when(n)}</time>}{n && n <= addDays(now, 30) && access(p.id).edit && <button className="btn ghost sm" onClick={() => patch('items', i.id, { backup: now }, 'Entretien noté')}>C’est fait</button>}<span className={'pill ' + ({ service: 'good', panne: 'bad', sorti: 'warn' }[i.state] ?? '')}>{STATES.materiel[i.state]}</span>{forms.actions('materiel', i)}</li> })}</ul></>
}
