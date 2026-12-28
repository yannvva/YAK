import { useState } from 'react'
import { Bot, Plus, SlidersHorizontal } from 'lucide-react'
import { useApp } from '../ctx'
import { AppIcon } from '../parts'
import { Segment } from '../ui'
import { AgentForm, FACE, SkillForm } from './Agents'
import { agentsOf, expertOf, skillsOf, SKILLS0 } from '../lib/presets'
import type { Agent, Skill } from '../types'

/** Chaque agent avec ses savoir-faire : on les ajoute et on les retire d'un clic */
export function AgentSkills({ onAdd }: { onAdd?(): void }) {
  const { data, save } = useApp(), [v, setV] = useState('agents'), [cfg, setCfg] = useState<Agent | null>(null), [form, setForm] = useState<Skill | 'new' | null>(null), all = skillsOf(data), on = all.filter(s => !s.off), agents = agentsOf(data), experts = data.projects.filter(p => !p.by).map(p => ({ p, a: expertOf(p, data) })), has = (a: Agent, s: Skill) => !a.skills || a.skills.includes(s.id)
  const flip = (a: Agent, s: Skill) => { const l = a.skills ?? on.map(x => x.id), n = l.includes(s.id) ? l.filter(x => x !== s.id) : [...l, s.id]; save('agents', { ...a, skills: on.every(x => n.includes(x.id)) ? undefined : n, createdAt: a.createdAt || new Date().toISOString() }, has(a, s) ? `${s.name} retiré de ${a.name}` : `${s.name} donné à ${a.name}`) }
  const from = (s: Skill) => data.library.find(l => l.skillId === s.id)?.repo ?? (SKILLS0.some(x => x.id === s.id) ? 'Fourni avec YAK' : 'Écrit par toi'), who = (s: Skill) => [...agents, ...experts.map(e => e.a)].filter(a => !a.off && has(a, s))
  const Card = ({ a, icon }: { a: Agent; icon: React.ReactNode }) => <article className={a.off ? 'card askill faded' : 'card askill'}><header>{icon}<div className="grow"><h2>{a.name}</h2><small>{a.job}</small></div><button className="btn ghost sm" onClick={() => setCfg(a)}><SlidersHorizontal size={15} />Régler</button></header><div className="chips">{on.map(s => <button key={s.id} className="chip sm" aria-pressed={has(a, s)} title={s.when} onClick={() => flip(a, s)}>{s.name}</button>)}</div><p className="quiet end">{on.filter(s => has(a, s)).length} savoir-faire sur {on.length}, joints seulement quand la demande s’y prête</p></article>
  return <><div className="tools"><Segment label="Vue" value={v} onChange={setV} options={{ agents: `Agents ${agents.length}`, experts: `Experts des projets ${experts.length}`, savoir: `Savoir-faire ${all.length}` }} /><span className="btns">{onAdd && <button className="btn ghost" onClick={onAdd}>Depuis GitHub</button>}<button className="btn" onClick={() => setForm('new')}><Plus size={17} />Nouveau savoir-faire</button></span></div>
    {v === 'savoir' ? <ul className="rows">{all.map(s => { const l = who(s); return <li key={s.id} className={s.off ? 'faded' : ''}><button className="main link2" onClick={() => setForm(s)}>{s.name}<small>{s.when}</small></button><span className="quiet">{from(s)}</span><span className="pill">{s.off ? 'Éteint' : l.length ? `${l.length} agent${l.length > 1 ? 's' : ''}` : 'Aucun agent'}</span><label className="switch"><input type="checkbox" role="switch" aria-label={'Activer ' + s.name} checked={!s.off} onChange={e => save('skills', { ...s, off: e.target.checked ? undefined : true, createdAt: s.createdAt || new Date().toISOString() }, e.target.checked ? 'Activé' : 'Éteint pour tous')} /></label></li> })}</ul>
      : <div className="askills">{v === 'agents' ? agents.map(a => { const I = FACE[a.id] ?? Bot; return <Card key={a.id} a={a} icon={<span className="sicon"><I size={20} aria-hidden /></span>} /> }) : experts.map(({ p, a }) => <Card key={p.id} a={a} icon={<AppIcon p={p} size={38} />} />)}</div>}
    {cfg && <AgentForm item={cfg} expert={cfg.id.startsWith('p-')} onClose={() => setCfg(null)} />}{form && <SkillForm item={form === 'new' ? undefined : form} onClose={() => setForm(null)} />}</>
}
