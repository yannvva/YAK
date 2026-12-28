import { useState } from 'react'
import { CodeXml, Pencil, Rocket, Tag } from 'lucide-react'
import { useApp } from '../ctx'
import { AppIcon } from '../parts'
import { Empty, Segment, useFilter, useMore } from '../ui'
import { frDate, safeUrl } from '../lib/logic'
import type { Data, Project } from '../types'
import { ghOf } from '../bits'

type Line = { key: string; at: string; kind: 'edit' | 'commit' | 'version' | 'deploy'; text: string; by?: string; url?: string; p: Project }
/** Modifications faites ici, commits, versions et déploiements, du plus récent au plus ancien */
export function historyOf(d: Data, ps: Project[]): Line[] {
  const out: Line[] = []
  for (const p of ps) {
    for (const j of d.journal) if (j.projectId === p.id) out.push({ key: j.id, at: j.at, kind: 'edit', text: j.text, p })
    const g = ghOf(d.sync, p)?.github
    if (!g) continue
    for (const c of g.commits) out.push({ key: p.id + c.sha, at: c.at, kind: 'commit', text: c.msg, by: c.by, url: c.url, p })
    if (g.release) out.push({ key: p.id + 'v', at: g.release.at, kind: 'version', text: `Version ${g.release.tag} publiée`, url: g.release.url, p })
    if (g.deploy) out.push({ key: p.id + 'd', at: g.deploy.at, kind: 'deploy', text: g.deploy.state === 'success' ? `Mise en ligne réussie (${g.deploy.env})` : `Mise en ligne : ${g.deploy.env}, ${['failure', 'error'].includes(g.deploy.state) ? 'échec' : 'en cours'}`, p })
  }
  return out.sort((a, b) => b.at.localeCompare(a.at))
}
const ICON = { edit: Pencil, commit: CodeXml, version: Tag, deploy: Rocket }
export function History({ ps, max, plain }: { ps: Project[]; max?: number; plain?: boolean }) {
  const { data, go } = useApp(), [f, setF] = useState('all'), fl = useFilter('Chercher dans l’historique'), all = historyOf(data, ps).filter(x => fl.test(x.p.id, x.text, x.by)), l = all.filter(x => f === 'all' || (f === 'edit' ? x.kind === 'edit' : x.kind !== 'edit')).slice(0, max ?? 3000), [cutL, more] = useMore(l, max ?? 60, f), many = ps.length > 1
  let last = ''
  return <>{!plain && <div className="tools"><Segment label="Type de mise à jour" value={f} onChange={setF} options={{ all: 'Tout', edit: 'Modifications', code: 'Code et mises en ligne' }} />{many && fl.node}</div>}
    {l.length ? <ul className={plain ? 'mini' : 'rows'}>{cutL.map(x => { const d = frDate(new Date(x.at), { weekday: 'long', day: 'numeric', month: 'long' }), head = !plain && d !== last, I = ICON[x.kind]; last = d
      return [head && <li key={'h' + x.key} className="dayhead"><h3>{d}</h3></li>, <li key={x.key}>{many ? <button aria-label={'Ouvrir ' + x.p.name} onClick={() => go('projet/' + x.p.id)}><AppIcon p={x.p} size={28} /></button> : <I size={18} aria-hidden />}<span className={plain ? 'grow' : 'main'}>{safeUrl(x.url) ? <a href={safeUrl(x.url)} target="_blank" rel="noopener noreferrer">{x.text}</a> : x.text}<small>{[many && x.p.name, x.by && `par ${x.by}`].filter(Boolean).join(', ')}</small></span><time>{frDate(new Date(x.at), plain ? { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit' })}</time></li>] })}{!plain && more && <li className="morerow">{more}</li>}</ul> : <Empty>{fl.on ? 'Rien ne correspond à ce filtre.' : 'Tes modifications, tes commits et tes mises en ligne s’afficheront ici.'}</Empty>}</>
}
