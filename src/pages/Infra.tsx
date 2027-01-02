import type { ReactNode } from 'react'
import { Database, ExternalLink, Plus, Server, Wrench } from 'lucide-react'
import { useApp } from '../ctx'
import { day, Empty, type FormColl, type Forms } from '../ui'
import { ENVS, STATES, type Item, type Page, type Project } from '../types'
import { addDays, ago, hostOf, safeUrl, today } from '../lib/logic'
import { ghOf } from '../bits'
import { basesOf } from '../lib/bases'

export function InfraPage({ p, forms, to, extra, more }: { p: Project; extra?: ReactNode; more?: ReactNode; forms: Forms; to(x: Page | 'modifier'): void }) {
  const { data, save } = useApp(), now = today(), of = (t: string) => data.items.filter(i => i.type === t && i.projectId === p.id).sort((a, b) => Object.keys(ENVS).indexOf(a.env ?? '') - Object.keys(ENVS).indexOf(b.env ?? '') || a.title.localeCompare(b.title)), gh = ghOf(data.sync, p)?.github, keys = data.secrets.filter(s => s.projectId === p.id)
  const state = (i: Item) => <span className={'pill ' + (i.state === 'ligne' ? 'good' : i.state === 'arret' ? '' : 'warn')}>{STATES[i.type][i.state]}</span>
  const open = (i: Item, l: string) => safeUrl(i.url) && <a className="btn ghost sm" href={safeUrl(i.url)} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} aria-hidden />{l}</a>
  const head = (t: string, f: FormColl, l: string) => <div className="tools gap"><h2>{t}</h2><button className="btn ghost" onClick={() => forms.add(f, { projectId: p.id })}><Plus size={17} />{l}</button></div>
  const live = basesOf(data).filter(b => b.projectId === p.id), envs = of('env'), bases = of('base'), services = of('service')
  return <>
    <section className="card s12 figures"><div><span>Environnements</span><b>{envs.length}</b></div><div><span>Bases de données</span><b>{bases.length + live.length}</b>{live.length > 0 && <small>{live.map(b => b.name).join(', ')}</small>}</div><div><span>Services</span><b>{services.length}</b></div><div><span>Accès et clés</span><b>{keys.length}</b><button className="link" onClick={() => to('acces')}>Ouvrir</button></div></section>
    <div className="grid12 under12">{extra}</div>{more}
    {head('Environnements', 'env', 'Ajouter')}
    {envs.length ? <div className="envs">{envs.map(i => { const c = gh && i.branch === gh.branch ? gh.commits[0] : undefined; return <article className="card" key={i.id}><header><h3><Server size={19} aria-hidden />{i.title}</h3>{state(i)}</header><dl>{[['Rôle', ENVS[i.env ?? 'prod']], ['Adresse', hostOf(i.url)], ['Hébergeur', i.category], ['Branche', i.branch], ['Version', i.version], ['Dernier commit', c && `${c.sha} ${c.msg}`]].filter(x => x[1]).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl><div className="foot2">{open(i, 'Ouvrir')}{forms.actions('env', i)}</div></article> })}</div> : <Empty>Décris où tourne ton projet : production, préproduction, développement.</Empty>}
    {head('Bases de données', 'base', 'Ajouter')}
    {live.length > 0 && <ul className="rows">{live.map(b => <li key={b.id}><span className="sicon" aria-hidden><Database size={20} /></span><span className="main"><b>{b.name}</b><small>{b.tables.length} tables, {b.total.toLocaleString('fr-FR')} lignes{b.users ? `, ${b.users} comptes` : ''}, lue {ago(b.at)}</small></span><button className="btn ghost sm" onClick={() => to('base')}>Voir les chiffres</button></li>)}</ul>}
    {bases.length ? <ul className="rows">{bases.map(i => { const next = i.every ? i.backup ? addDays(i.backup, i.every) : now : undefined, late = !!next && next <= now && i.state !== 'arret'; return <li key={i.id}><span className="sicon" aria-hidden><Database size={20} /></span><span className="main"><b>{i.title}</b><small>{[i.engine, ENVS[i.env ?? 'prod'], i.place].filter(Boolean).join(', ')}</small><small className={late ? 'err' : ''}>{i.backup ? `Sauvegardée le ${day(i.backup)}${i.every ? `, tous les ${i.every} jours` : ''}` : i.every ? 'Jamais sauvegardée' : 'Sauvegarde non suivie'}</small></span>{state(i)}{i.every && <button className={late ? 'btn sm' : 'btn ghost sm'} onClick={() => save('items', { ...i, backup: now }, 'Sauvegarde notée')}>Sauvegarde faite</button>}{open(i, 'Console')}{forms.actions('base', i)}</li> })}</ul> : live.length ? null : <Empty>Ajoute tes bases pour savoir où sont tes données et quand elles ont été sauvegardées.</Empty>}
    {head('Services utilisés', 'service', 'Ajouter')}
    {services.length ? <ul className="rows">{services.map(i => <li key={i.id}><span className="sicon" aria-hidden><Wrench size={20} /></span><span className="main"><b>{i.title}</b><small>{[i.category, i.note].filter(Boolean).join(', ')}</small></span>{state(i)}{open(i, 'Console')}{forms.actions('service', i)}</li>)}</ul> : <Empty>Paiement, e-mails, mesure d’audience : liste ce dont ton projet dépend.</Empty>}</>
}
