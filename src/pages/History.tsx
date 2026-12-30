import { useMemo, useState } from 'react'
import { CircleCheck, CirclePlus, CodeXml, Download, Pencil, Rocket, ServerCrash, Tag, Trash2, type LucideIcon } from 'lucide-react'
import { useApp } from '../ctx'
import { AppIcon } from '../parts'
import { Empty, Segment, useFilter, useMore } from '../ui'
import { addDays, frDate, safeUrl, today } from '../lib/logic'
import { INC_LABEL, lasted, minutes } from '../lib/monitor'
import type { Data, Project } from '../types'
import { download, ghOf } from '../bits'
import { Select } from '../select'

type Kind = 'add' | 'edit' | 'del' | 'commit' | 'version' | 'deploy' | 'incident' | 'fixed'
type Line = { key: string; at: string; kind: Kind; text: string; what?: string; by?: string; why?: string; who?: 'toi' | 'yak'; url?: string; to?: string; p: Project }
const INFO: Record<Kind, [LucideIcon, string, string]> = { add: [CirclePlus, 'Ajout', 'good'], edit: [Pencil, 'Modification', ''], del: [Trash2, 'Suppression', 'bad'], commit: [CodeXml, 'Code', 'info'], version: [Tag, 'Version', 'info'], deploy: [Rocket, 'Mise en ligne', 'info'], incident: [ServerCrash, 'Incident', 'bad'], fixed: [CircleCheck, 'Incident réglé', 'good'] }
const FAMILY = { edit: ['add', 'edit', 'del'], code: ['commit', 'version', 'deploy'], site: ['incident', 'fixed'] } as Record<string, Kind[]>
const sort = (t: string): Kind => /supprim|retir|effac/i.test(t) ? 'del' : /ajout|cré[ée]|import|nouve/i.test(t) ? 'add' : 'edit'
const dayOf = (at: string) => new Date(at).toLocaleDateString('sv-SE')
/** Modifications faites ici, code, mises en ligne et incidents, du plus récent au plus ancien */
/** Ce qui n'appartient à aucun projet */
export const NONE: Project = { id: '', name: 'Sans projet', color: '#7B7F89', status: 'actif', createdAt: '', links: [] }
export function historyOf(d: Data, ps: Project[], loose = false): Line[] {
  const out: Line[] = [], own = new Map(ps.map(p => [p.id, p]))
  for (const j of d.journal) { const p = own.get(j.projectId) ?? (loose && !j.projectId ? NONE : undefined); if (!p) continue; const m = j.text.match(/^(.{3,60}?) : (.+)$/s); out.push({ key: j.id, at: j.at, kind: sort(m?.[1] ?? j.text), text: m?.[2] ?? j.text, what: m?.[1], by: j.by, why: j.why, who: j.by ? 'yak' : 'toi', ...(p.id && { to: `projet/${p.id}/journal` }), p }) }
  for (const p of ps) {
    const g = ghOf(d.sync, p)?.github
    if (g) {
      for (const c of g.commits) out.push({ key: p.id + c.sha, at: c.at, kind: 'commit', text: c.msg, by: c.by, url: c.url, p })
      if (g.release) out.push({ key: p.id + 'v', at: g.release.at, kind: 'version', text: `Version ${g.release.tag} publiée`, url: g.release.url, p })
      if (g.deploy) out.push({ key: p.id + 'd', at: g.deploy.at, kind: 'deploy', text: g.deploy.state === 'success' ? `Mise en ligne réussie (${g.deploy.env})` : `Mise en ligne : ${g.deploy.env}, ${['failure', 'error'].includes(g.deploy.state) ? 'échec' : 'en cours'}`, p })
    }
    for (const x of d.checks.find(c => c.id === p.id)?.inc ?? []) { out.push({ key: x.id, at: x.at, kind: 'incident', text: INC_LABEL[x.kind], what: x.why, to: 'surveillance/incidents', p }); if (x.end) out.push({ key: x.id + 'f', at: x.end, kind: 'fixed', text: `${INC_LABEL[x.kind]} : réglé`, what: `après ${lasted(minutes(x))}`, to: 'surveillance/incidents', p }) }
  }
  return out.sort((a, b) => b.at.localeCompare(a.at))
}
const Text = ({ x }: { x: Line }) => { const { go } = useApp(), u = safeUrl(x.url); return u ? <a href={u} target="_blank" rel="noopener noreferrer">{x.text}</a> : x.to ? <button className="link2" onClick={() => go(x.to!)}>{x.text}</button> : <>{x.text}</> }
const SINCE: Record<string, string> = { 7: '7 jours', 30: '30 jours', 90: '3 mois', 0: 'Depuis le début' }

/** Dernières lignes, pour les cartes du Dashboard et d'un dossier */
function Short({ ps, max }: { ps: Project[]; max: number }) {
  const { data, go } = useApp(), many = ps.length > 1, l = useMemo(() => historyOf(data, ps), [data, ps.map(p => p.id).join()]).slice(0, max)
  return l.length ? <ul className="mini">{l.map(x => { const I = INFO[x.kind][0]; return <li key={x.key}>{many ? <button aria-label={'Ouvrir ' + x.p.name} onClick={() => go('projet/' + x.p.id)}><AppIcon p={x.p} size={28} /></button> : <I size={18} aria-hidden />}<span className="grow"><Text x={x} /><small>{[many && x.p.name, x.what, x.by && `par ${x.by}`].filter(Boolean).join(', ')}</small></span><time>{frDate(new Date(x.at), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time></li> })}</ul> : <Empty>Tes modifications, tes commits et tes mises en ligne s’afficheront ici.</Empty>
}
export function History({ ps, max, plain, page }: { ps: Project[]; max?: number; plain?: boolean; page?: boolean }) { return plain ? <Short ps={ps} max={max ?? 8} /> : <Full ps={ps} page={page} /> }

function Full({ ps, page }: { ps: Project[]; page?: boolean }) {
  const { data, go, toast } = useApp(), [f, setF] = useState('all'), [since, setSince] = useState('30'), [pick, setPick] = useState(''), [who, setWho] = useState('tous'), fl = useFilter('Chercher dans l’historique'), many = ps.length > 1, now = today()
  const whole = useMemo(() => historyOf(data, ps, page), [data, ps.map(p => p.id).join()]), from = since === '0' ? '' : addDays(now, 1 - +since), period = whole.filter(x => dayOf(x.at) >= from && fl.test(x.p.id, x.text, x.what, x.by, x.why, x.p.name) && (who === 'tous' || x.who === who)), kinds = period.filter(x => f === 'all' || FAMILY[f].includes(x.kind)), l = kinds.filter(x => !pick || dayOf(x.at) === pick), [cut, more] = useMore(l, 60, f + since + pick + who)
  const n = (k: string) => period.filter(x => FAMILY[k].includes(x.kind)).length, dayN = whole.filter(x => dayOf(x.at) === now).length
  // Les 30 derniers jours au plus, un trait par jour ; cliquer sur un jour n'affiche que lui
  const span = since === '7' ? 7 : 30, by = new Map<string, number>(); for (const x of kinds) by.set(dayOf(x.at), (by.get(dayOf(x.at)) ?? 0) + 1); const bars = Array.from({ length: span }, (_, i) => { const d = addDays(now, i + 1 - span); return { d, n: by.get(d) ?? 0 } }), top = Math.max(1, ...bars.map(x => x.n)), best = [...ps].map(p => ({ p, n: period.filter(x => x.p.id === p.id).length })).sort((a, b) => b.n - a.n)[0]
  async function out() {
    const { makeXlsx } = await import('../lib/makefile'), rows = l.map(x => [{ d: dayOf(x.at) }, new Date(x.at).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }), x.p.name, INFO[x.kind][1], x.text, x.what, x.by ?? (x.who === 'toi' ? 'Moi' : ''), x.why, x.url]); if (!rows.length) return toast('Rien à exporter sur cette période', true)
    if (!download(`historique-${now}.xlsx`, makeXlsx([{ name: 'Historique', cols: ['Date', 'Heure', 'Projet', 'Type', 'Élément', 'Détail', 'Par', 'Pourquoi', 'Lien'], rows }], 'Historique'), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')) toast('Le téléchargement marche dans ta version installée')
  }
  let last = ''
  return <>{page && <header className="page"><div><h1>Historique</h1><p className="lead">Tout ce qui a changé dans tes projets : fiches, code, mises en ligne et incidents.</p></div><button className="btn ghost" onClick={out} disabled={!l.length}><Download size={16} />Exporter en Excel</button></header>}
    {whole.length > 0 && <section className="card histc"><div className="histn"><div><span>Aujourd’hui</span><b>{dayN}</b></div><div><span>Modifications</span><b>{n('edit')}</b></div><div><span>Code et mises en ligne</span><b>{n('code')}</b></div><div><span>Incidents</span><b>{period.filter(x => x.kind === 'incident').length}</b></div>{many && best?.n > 0 && <div><span>Le plus actif</span><button className="tag" onClick={() => go('projet/' + best.p.id)}><AppIcon p={best.p} size={24} /><b>{best.p.name}</b></button></div>}</div>
      <div className="histbars" role="group" aria-label={`Activité des ${span} derniers jours`}>{bars.map(x => <button key={x.d} aria-pressed={pick === x.d} disabled={!x.n} aria-label={`${frDate(new Date(x.d + 'T12:00'), { day: 'numeric', month: 'long' })} : ${x.n} élément${x.n > 1 ? 's' : ''}`} title={`${frDate(new Date(x.d + 'T12:00'), { day: 'numeric', month: 'long' })} : ${x.n}`} onClick={() => setPick(pick === x.d ? '' : x.d)}><i style={{ height: `${x.n ? Math.max(9, x.n / top * 100) : 4}%` }} /></button>)}</div><p className="ends"><span>{frDate(new Date(bars[0].d + 'T12:00'), { day: 'numeric', month: 'short' })}</span><span>{pick ? <button className="link" onClick={() => setPick('')}>Afficher tous les jours</button> : 'Clique sur un jour pour le voir seul'}</span><span>aujourd’hui</span></p></section>}
    <div className="tools"><Segment label="Type de mise à jour" value={f} onChange={setF} options={{ all: 'Tout', edit: 'Modifications', code: 'Code', site: 'Incidents' }} /><span className="histf">{many && fl.node}<Select className="slim" aria-label="Fait par" value={who} onChange={e => setWho(e.target.value)}><option value="tous">Tout le monde</option><option value="toi">Par moi</option><option value="yak">Agents et règles</option></Select><Select className="slim" aria-label="Période" value={since} onChange={e => { setSince(e.target.value); setPick('') }}>{['7', '30', '90', '0'].map(k => <option key={k} value={k}>{SINCE[k]}</option>)}</Select></span></div>
    {l.length ? <ul className="rows histl">{cut.map(x => { const k = dayOf(x.at), head = k !== last, [I, label, tone] = INFO[x.kind]; last = k
      return [head && <li key={'h' + x.key} className="dayhead"><h2>{k === now ? 'Aujourd’hui' : k === addDays(now, -1) ? 'Hier' : frDate(new Date(x.at), { weekday: 'long', day: 'numeric', month: 'long' })}</h2></li>, <li key={x.key}><span className={'hicon ' + tone} title={label}><I size={17} aria-hidden /><span className="sr">{label}</span></span><span className="main"><Text x={x} /><small>{[x.what, x.by ? `par ${x.by}` : x.who === 'toi' && 'par toi'].filter(Boolean).join(', ') || label}</small>{x.why && <small className="whyl">{x.why}</small>}</span>{many && x.p.id && <button className="tag" onClick={() => go('projet/' + x.p.id)}><AppIcon p={x.p} size={20} />{x.p.name}</button>}<time>{frDate(new Date(x.at), { hour: '2-digit', minute: '2-digit' })}</time></li>] })}{more && <li className="morerow">{more}</li>}</ul>
      : <Empty action={whole.length ? <button className="btn ghost" onClick={() => { fl.clear(); setF('all'); setSince('0'); setPick(''); setWho('tous') }}>Tout afficher</button> : undefined}>{whole.length ? 'Rien ne correspond à ces filtres.' : 'Tes modifications, tes commits et tes mises en ligne s’afficheront ici dès le premier changement.'}</Empty>}</>
}
