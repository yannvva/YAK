import { useState } from 'react'
import { useApp } from '../ctx'
import { eur, Segment } from '../ui'
import { Card, ProjIcon } from '../parts'
import { hm, sitesTime, spentAll, yieldOf } from '../lib/mesure'
import { addDays, parseAmount, today } from '../lib/logic'

/** Ce que rapporte le temps passé : par projet, puis par chantier ou par grosse tâche */
export function TimeCard({ projectId }: { projectId?: string }) {
  const { data, own, project, patch, go, access } = useApp(), now = today(), [span, setSpan] = useState('30'), from = addDays(now, -(+span - 1)), p = project(projectId), [v, setV] = useState<string | null>(null)
  const any = spentAll(projectId ? data.tasks.filter(t => t.projectId === projectId) : own.tasks); if (projectId ? !p || !access(projectId).mine : !any) return null
  const pick = <Segment label="Période du temps passé" value={span} onChange={setSpan} options={{ 30: '30 jours', 90: '3 mois', 365: '1 an' }} />
  if (!projectId) { const l = own.projects.map(p => ({ p, y: yieldOf(p, own, from, now) })).filter(x => x.y.min).sort((a, b) => b.y.min - a.y.min), top = Math.max(1, ...l.map(x => x.y.min)); return <Card title="Où passe mon temps" span={12} action={pick}>{l.length ? <ul className="cats timel">{l.map(({ p, y }) => <li key={p.id}><button className="tag" onClick={() => go(`projet/${p.id}/argent`)}><ProjIcon id={p.id} size={20} />{p.name}</button><i aria-hidden><b style={{ width: `${y.min / top * 100}%` }} /></i><strong>{hm(y.min)}</strong><span className="quiet">{y.hour === null ? '' : `${eur(y.hour)} par heure`}</span></li>)}</ul> : <p className="quiet">Aucun temps noté sur cette période.</p>}</Card> }
  const y = yieldOf(p!, data, from, now), sites = sitesTime(p!, data), big = data.tasks.filter(t => t.projectId === projectId).map(t => ({ t, n: spentAll([t], from, now) })).filter(x => x.n).sort((a, b) => b.n - a.n).slice(0, 5)
  const save = () => { if (v === null) return; const n = v.trim() ? parseAmount(v.replace(/€/g, '')) : 0; setV(null); if (n != null && n >= 0 && n !== (p!.hour ?? 0)) patch('projects', p!.id, { hour: n || undefined }, 'Coût horaire enregistré') }
  return <Card title="Temps et rentabilité" span={12} action={any ? pick : undefined}>{!any ? <p className="quiet">Note ton temps sur une tâche, ou lance le chrono : YAK calcule ce que te rapporte une heure sur {p!.name}.</p> : <><div className="figures"><div><span>Temps passé</span><b>{hm(y.min)}</b></div><div><span>Résultat</span><b className={y.net < 0 ? 'err' : ''}>{eur(y.net)}</b><small>revenus moins dépenses</small></div><div><span>Gagné par heure</span><b>{y.hour === null ? 'Trop peu' : eur(y.hour)}</b></div>{!!p!.hour && <div><span>Après le coût du temps</span><b className={y.real < 0 ? 'err' : ''}>{eur(y.real)}</b><small>{eur(y.cost)} de temps</small></div>}</div>
    <label className="hourc"><span>Une heure te coûte</span><input inputMode="decimal" placeholder="35" value={v ?? (p!.hour ? String(p!.hour / 100).replace('.', ',') : '')} onChange={e => setV(e.target.value)} onBlur={save} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }} />€</label>
    {sites.length > 0 && <div className="scroll"><table className="wide"><thead><tr><th>Chantier</th><th>Temps</th><th>Prix HT</th><th>Achats</th><th>Coût du temps</th><th>Reste</th></tr></thead><tbody>{sites.map(s => <tr key={s.i.id}><th>{s.i.title}</th><td>{hm(s.min)}</td><td>{s.i.amount ? eur(s.i.amount) : '—'}</td><td>{eur(s.buy)}</td><td>{p!.hour ? eur(s.cost) : '—'}</td><td className={s.left < 0 ? 'err' : ''}>{s.i.amount ? eur(s.left) : '—'}</td></tr>)}</tbody></table></div>}
    {big.length > 0 && <ul className="mini">{big.map(({ t, n }) => <li key={t.id}><span className="grow">{t.title}</span><b>{hm(n)}</b></li>)}</ul>}</>}</Card>
}
