import { Vue360 } from './Vue'
import { BaseKpis } from './Suivi'
import { Apercu } from './Apercu'
import { BugFiche, CodeFiche, SiteFiche, TechFiche, useSupaWanted } from './Fiche'
import { PiecesPage } from './Pieces'
import { MaterielPage } from './Materiel'
import { wanted } from '../lib/pick'
import { nextBill } from '../lib/invoice'
import { Suspense, useEffect, useRef, useState } from 'react'
import { later } from '../later'
import { billed } from '../lib/invoice'
import { MessageCircle, AtSign, Banknote, CodeXml, FolderOpen, Landmark, LayoutDashboard, ListChecks, AlertTriangle, ExternalLink, FileText, Mail, Pencil, Phone, Plus, SlidersHorizontal, Trash2, Users } from 'lucide-react'
import { newId, useApp } from '../ctx'
import { KIND_ICON, AppIcon, Board, Card, MoneyChart } from '../parts'
import { Calendar } from '../calendar'
import { Confirm, day, Empty, eur, IconBtn, type Forms } from '../ui'
import { Glass } from '../Glass'
import { List, mailUrl, MoneyPage } from './Lists'
import { ProjectForm } from './ProjectForm'
import { HubCard } from '../hub'
import { SiteCard } from './Monitor'
import { ShareModal, SharedBar } from './Share'
import { SharedOverview } from './SharedOver'
import { TaskBoard } from './Tasks'
import { SocialCard, SocialPage } from './Social'
import { CodePage } from './Code'
import { ContactsPage } from './Contacts'
import { ProjectFiles } from './Docs'
import { LaunchButton, LaunchGrid, SupabaseCard } from './Services'
import { CompanyPage, kbisState } from './Company'
const TABS: Record<string, typeof Users> = { 'Vue d’ensemble': LayoutDashboard, Travail: ListChecks, Fichiers: FolderOpen, 'Ventes et argent': Banknote, Mail, Contacts: Users, 'Site et code': CodeXml, Réseaux: AtSign, Administratif: Landmark, 'Expert IA': MessageCircle }
import { AskBar } from './Ask'
import { Setup } from './Setup'
import { lineOf, TodoList, type Line } from './Todo'
import { accountsOf } from '../lib/social'
import { launches } from '../lib/services'
import { AmazonPage } from './Amazon'
import { BugList, BugsPage } from './Bugs'
import { ImportPage } from './Import'
import { ChatPanel } from './Chat'
import { AgentForm } from './Agents'
import { expertOf } from '../lib/presets'
import { amazonTotals, flags } from '../lib/amazon'
import { alerts, isLow } from '../lib/alerts'
import { brief } from '../lib/brief'
import { History } from './History'
import { GoalsCard } from './Objectifs'
import { LocalCard } from './Local'
import { SalesPage } from './Sales'
import { cash } from '../lib/stripe'
import { InfraPage } from './Infra'
import { ProjectBase } from './Bases'
import { useMeasure } from '../connect'
import { AccessCard, SecretList } from './Vault'
import { auditFor, GROUPS, KINDS, PAGES, pagesOf, STATES, STATUS, type Coll, type Note, type Page, type Project } from '../types'
import { ago, addDays, events, hostOf, monthRange, safeUrl, today, totals } from '../lib/logic'
import { DayBars, QuickAdd, RunPill, ghOf, salesOf, useCopy } from '../bits'
const MailPage = later(() => import('./Mail'), 'MailPage')

type P = { p: Project; forms: Forms; to(page: Page | 'modifier'): void }
const LINKED: Coll[] = ['tasks', 'deadlines', 'money', 'docs', 'contacts', 'mailboxes', 'follows', 'items', 'notes', 'journal', 'secrets', 'sync', 'checks', 'memories', 'library']
const at = (s: string) => new Date(s).toLocaleString('fr-FR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })

function Overview({ p, forms, to }: P) {
  const { data } = useApp(), now = today(), [from] = monthRange(now.slice(0, 7)), on = pagesOf(p)
  const mine = <T extends { projectId?: string }>(r: T[]) => r.filter(x => x.projectId === p.id)
  const dated = events(data, now, addDays(now, 60)).filter(e => e.projectId === p.id && e.kind !== 'payment'), tasks = mine(data.tasks), openT = tasks.filter(t => !t.done), undated = openT.filter(t => !t.due)
  const t = totals(data.money, from, now, p.id), items = mine(data.items), docs = mine(data.docs), people = mine(data.contacts), mails = mine(data.mailboxes)
  const pct = p.goal ? Math.round(t.income / p.goal * 100) : 0
  const low = items.filter(isLow), sites = items.filter(i => i.type === 'chantier' && i.state !== 'clos'), dev = items.filter(i => i.type === 'fonction' && i.state !== 'livre').sort((a, b) => +(b.state === 'encours') - +(a.state === 'encours')), sell = items.filter(i => i.type === 'produit' && i.state === 'vente')
  const kind = p.kind ?? 'site', gh = ghOf(data.sync, p)?.github, al = alerts(data, now).filter(a => a.projectId === p.id && !a.key.startsWith('mi') && a.level !== 'info'), co = data.companies.find(c => c.id === p.companyId), sl = salesOf(data.sync, p)?.sales
  // Une seule liste : les alertes d'abord, puis les tâches sans date que rien d'autre ne rappelle
  const seen = new Set(al.map(a => a.key)), plan: Line[] = [...al.map(lineOf), ...dated.filter(e => !e.later && !seen.has(e.key) && e.kind !== 'kbis').map((e): Line => ({ key: e.key, level: 'info', title: e.title, due: e.date, projectId: p.id, page: 'calendrier', event: e.key })), ...undated.filter(t => t.wait === undefined && !(t.from && seen.has(t.from))).sort((a, b) => +!!b.high - +!!a.high).map((t): Line => ({ key: 't' + t.id, level: 'info', title: t.title, why: t.high ? 'Prioritaire' : t.doing ? 'En cours' : undefined, projectId: p.id, page: 'taches' }))]
  const links = launches(p).length
  return <div className="grid12 over">
    <Vue360 p={p} solo aside={<Apercu key={p.id} p={p} />} />
    <BaseKpis p={p} onOpen={() => to('base')} />
    <Card title="À faire" span={8} action={<button className="link" onClick={() => to('taches')}>Toutes les tâches</button>}>{plan.length ? <TodoList list={plan} forms={forms} max={6} tag={false} /> : <p className="quiet">Rien à faire pour l’instant.</p>}<div className="end"><QuickAdd projectId={p.id} /></div></Card>
    {on.includes('acces') ? <AccessCard p={p} onOpen={() => to('acces')} /> : <Card title="Raccourcis" span={4}><LaunchGrid p={p} onEdit={() => to('modifier')} /></Card>}
    <GoalsCard projectId={p.id} />
    <div className="s12"><AskBar pid={p.id} ideas={[`Où en est ${p.name} ?`, 'Quoi de neuf depuis une semaine ?', ...(items.some(i => i.type === 'offre') ? ['Que dois-je recommander ?'] : items.some(i => i.type === 'produit' && i.stock !== undefined) ? ['Où en sont les stocks ?'] : []), 'Qui dois-je relancer ?']} /></div>
    <Setup p={p} to={to} />
    {on.includes('argent') && (t.income > 0 || t.expense > 0 || !!p.goal || mine(data.money).length > 0) && <Card title="Revenus du mois" span={5} onOpen={() => to('argent')}><p className="big">{eur(t.income)}</p>
      {p.goal ? <><div className="meter" role="meter" aria-label="Objectif de revenus" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100}><i style={{ width: Math.min(100, pct) + '%' }} /></div><p className="quiet">{pct} % de l’objectif de {eur(p.goal)}. {eur(t.expense)} de dépenses, résultat {eur(t.net)}.</p></> : <p className="quiet">{eur(t.expense)} de dépenses, résultat {eur(t.net)}.</p>}<MoneyChart projectId={p.id} months={6} /></Card>}
    {on.includes('produits') && kind === 'boutique' && items.some(i => i.type === 'produit') && <Card title="Produits" onOpen={() => to('produits')}>{items.some(i => i.type === 'produit') ? <><p className="big sm">{sell.length}<span> en vente</span></p>{low.length ? <ul className="mini">{low.slice(0, 3).map(i => <li key={i.id}><AlertTriangle size={18} className="warnc" aria-hidden /><button className="grow" onClick={() => forms.edit('produit', i)}>{i.title}<small>Stock bas : {i.stock} restant{i.stock! > 1 ? 's' : ''}</small></button></li>)}</ul> : <p className="quiet">Aucun stock bas.</p>}</> : <><p className="quiet">Suis tes prix, tes marges et tes stocks.</p><button className="btn ghost" onClick={() => forms.add('produit', { projectId: p.id })}>Ajouter un produit</button></>}</Card>}
    {on.includes('amazon') && items.some(i => i.type === 'offre') && (t2 => <Card title="Amazon" span={8} onOpen={() => to('amazon')}>{items.some(i => i.type === 'offre') ? <><div className="metrics"><div><span>Ventes, 30 jours</span><b>{eur(t2.sales)}</b></div><div><span>Gain net estimé</span><b>{eur(t2.profit)}</b></div><div><span>Stock</span><b>{eur(t2.stock)}</b></div></div><ul className="mini">{items.flatMap(i => flags(i, data.items)).slice(0, 3).map(f => <li key={f.text}><AlertTriangle size={17} className="warnc" aria-hidden /><button className="grow" onClick={() => to('amazon')}>{f.text}</button></li>)}</ul></> : <><p className="quiet">Marges, stock FBA et réassort de tes produits.</p><button className="btn ghost" onClick={() => to('amazon')}>Importer un rapport</button></>}</Card>)(amazonTotals(items))}
    {on.includes('bugs') && items.filter(i => i.type === 'bug' && i.state !== 'corrige').length > 1 && <Card title="Bugs à corriger" onOpen={() => to('bugs')}><BugList pid={p.id} max={4} /></Card>}
    {on.includes('chantiers') && kind === 'btp' && sites.length > 0 && <Card title="Chantiers" onOpen={() => to('chantiers')}>{sites.length ? <ul className="mini">{sites.slice(0, 3).map(i => <li key={i.id}><button className="grow" onClick={() => forms.edit('chantier', i)}>{i.title}<small>{STATES.chantier[i.state]}{i.amount ? `, ${eur(i.amount)} HT` : ''}</small><span className="meter"><i style={{ width: (i.progress ?? 0) + '%' }} /></span></button><b>{i.progress ?? 0} %</b></li>)}</ul> : <><p className="quiet">Suis l’avancement et les montants de tes chantiers.</p><button className="btn ghost" onClick={() => forms.add('chantier', { projectId: p.id })}>Ajouter un chantier</button></>}</Card>}
    {on.includes('feuille') && dev.length > 0 && <Card title="Feuille de route" onOpen={() => to('feuille')}>{dev.length ? <ul className="mini">{dev.slice(0, 4).map(i => <li key={i.id}><button className="grow" onClick={() => forms.edit('fonction', i)}>{i.title}</button><span className="pill">{STATES.fonction[i.state]}</span></li>)}</ul> : <><p className="quiet">Note les fonctions à développer et suis leur avancement.</p><button className="btn ghost" onClick={() => forms.add('fonction', { projectId: p.id })}>Ajouter une fonction</button></>}</Card>}
    {on.includes('ventes') && sl && <Card title="Ventes" onOpen={() => to('ventes')}>{sl ? <><p className="big sm">{cash(sl.d30, sl.currency)}<span> en 30 jours</span></p><DayBars days={sl.days} from={sl.from} currency={sl.currency} /></> : <><p className="quiet">Tes vraies ventes, lues directement chez Stripe.</p><button className="btn ghost" onClick={() => to('ventes')}>Relier Stripe</button></>}</Card>}
    {on.includes('code') && gh && <Card title="Code" onOpen={() => to('code')}>{gh ? <><p className="big sm">{ago(gh.pushedAt)}</p><p className="quiet">Dernier push{gh.commits[0] && ` : ${gh.commits[0].msg}, par ${gh.commits[0].by}`}</p><div className="chips end"><RunPill run={gh.run} />{!!gh.pulls?.length && <span className="pill">{gh.pulls.length} demande{gh.pulls.length > 1 ? 's' : ''}</span>}{!!gh.issues?.length && <span className="pill">{gh.issues.length} problème{gh.issues.length > 1 ? 's' : ''}</span>}</div></> : <><p className="quiet">{p.repo ? 'Dépôt relié. Ouvre la page Code pour lire les derniers commits.' : 'Suis le dernier push, les tests et les déploiements.'}</p><button className="btn ghost" onClick={() => to('code')}>{p.repo ? 'Lire le dépôt' : 'Relier GitHub'}</button></>}</Card>}
    {on.includes('societe') && co && <Card title="Société" onOpen={() => to('societe')}>{co ? <><p className="co">{co.name}</p><p className="quiet">{[co.legal, co.siren && `SIREN ${co.siren}`, co.manager].filter(Boolean).join(', ')}</p><p className="end"><span className={'pill ' + kbisState(co, now)[1]}>{kbisState(co, now)[0]}</span></p></> : <><p className="quiet">SIRET, TVA, Kbis et statuts.</p><button className="btn ghost" onClick={() => to('societe')}>Relier la société</button></>}</Card>}
    {on.includes('acces') && links > 0 && <Card title="Raccourcis" action={<button className="link" onClick={() => to('modifier')}>Configurer</button>}><div className={links > 6 ? 'compact many' : 'compact'}><LaunchGrid p={p} onEdit={() => to('modifier')} /></div></Card>}
    {accountsOf(data, p.id).length > 0 && <SocialCard p={p} onOpen={() => to('reseaux')} />}
    {on.includes('fichiers') && docs.length > 0 && <Card title="Fichiers" onOpen={() => to('fichiers')} action={<button className="link" onClick={() => forms.add('docs', { projectId: p.id })}>Ajouter</button>}>{docs.length ? <ul className="mini">{[...docs].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 4).map(d => <li key={d.id}><FileText size={18} aria-hidden /><a className="grow" href={safeUrl(d.url)} target="_blank" rel="noopener noreferrer">{d.title}<small>{d.category}</small></a></li>)}</ul> : <p className="quiet">Contrats, Kbis, logos : range-les ici.</p>}</Card>}
    {on.includes('contacts') && people.length + mails.length > 0 && <Card title="Contacts" onOpen={() => to('contacts')} action={<button className="link" onClick={() => forms.add('contacts', { projectId: p.id })}>Ajouter</button>}>{people.length + mails.length ? <ul className="mini">{mails.slice(0, 2).map(m => { const u = mailUrl(m); return <li key={m.id}><Mail size={18} aria-hidden /><span className="grow">{m.address}<small>{m.usage ?? 'Boîte du projet'}</small></span>{u && <a className="link" href={u} target="_blank" rel="noopener noreferrer">Ouvrir</a>}</li> })}{people.slice(0, 3).map(c => <li key={c.id}><span className="avatar" aria-hidden>{c.name[0]?.toUpperCase()}</span><button className="grow" onClick={() => forms.edit('contacts', c)}>{c.name}<small>{c.role ?? c.email}</small></button>{c.phone && <a className="icon" aria-label={'Appeler ' + c.name} href={'tel:' + c.phone.replace(/[^+\d]/g, '')}><Phone size={17} /></a>}</li>)}</ul> : <p className="quiet">Clients, fournisseurs, boîtes mail du projet.</p>}</Card>}
    <Card title="Historique" onOpen={() => to('journal')}><History ps={[p]} max={3} plain /></Card>
  </div>
}

function Products({ p, forms }: P) {
  const { data } = useApp(), l = data.items.filter(i => i.type === 'produit' && i.projectId === p.id).sort((a, b) => a.title.localeCompare(b.title)), value = l.reduce((s, i) => s + (i.cost ?? 0) * (i.stock ?? 0), 0), low = l.filter(isLow).length
  return <><div className="tools"><p className="lead">{l.length ? `${eur(value)} de stock au prix coûtant${low ? `, ${low} produit${low > 1 ? 's' : ''} à réapprovisionner` : ''}.` : ''}</p><button className="btn" onClick={() => forms.add('produit', { projectId: p.id })}><Plus size={17} />Nouveau produit</button></div>
    {l.length ? <div className="card scroll"><table className="wide"><thead><tr><th>Produit</th><th>État</th><th>Prix</th><th>Coût</th><th>Marge</th><th>Stock</th><th><span className="sr">Actions</span></th></tr></thead><tbody>{l.map(i => { const m = i.price && i.cost !== undefined ? i.price - i.cost : undefined; return <tr key={i.id}><th><button onClick={() => forms.edit('produit', i)}>{i.title}</button></th><td><span className={i.state === 'vente' ? 'pill good' : 'pill'}>{STATES.produit[i.state]}</span></td><td>{i.price !== undefined ? eur(i.price) : '—'}</td><td>{i.cost !== undefined ? eur(i.cost) : '—'}</td><td>{m !== undefined ? `${eur(m)} (${Math.round(m / i.price! * 100)} %)` : '—'}</td><td>{i.stock ?? '—'}{isLow(i) && <span className="pill warn">Bas</span>}</td><td>{forms.actions('produit', i)}</td></tr> })}</tbody></table></div> : <Empty>Ajoute tes produits pour suivre prix, marge et stock.</Empty>}</>
}
function ItemBoard({ p, forms, type }: P & { type: 'chantier' | 'fonction' }) {
  const { data, patch, access } = useApp(), ac = access(p.id), bills = ac.mine || !!ac.parts?.includes('argent'), l = data.items.filter(i => i.type === type && i.projectId === p.id), run = l.filter(i => i.state === 'encours'), total = run.reduce((s, i) => s + (i.amount ?? 0), 0), done = run.reduce((s, i) => s + (i.amount ?? 0) * (i.progress ?? 0) / 100, 0)
  return <><div className="tools"><p className="lead">{type === 'chantier' && total > 0 ? `${eur(total)} HT en cours, dont ${eur(Math.round(done))} réalisés d’après l’avancement.` : ''}</p><button className="btn" onClick={() => forms.add(type, { projectId: p.id })}><Plus size={17} />{type === 'chantier' ? 'Nouveau chantier' : 'Nouvelle fonction'}</button></div>
    <Board columns={Object.entries(STATES[type]).map(([key, label]) => ({ key, label }))} rows={l} colOf={i => i.state} nameOf={i => i.title} onOpen={i => forms.edit(type, i)} onMove={(i, state) => patch('items', i.id, { state, ...(state === 'clos' && type === 'chantier' && { progress: 100 }) }, `Déplacé dans ${STATES[type][state]}`)} add={state => forms.add(type, { projectId: p.id, state })}
      card={i => <>{(i.client || i.place) && <p>{[i.client, i.place].filter(Boolean).join(', ')}</p>}{i.note && <p>{i.note}</p>}{type === 'chantier' && <><div className="meter"><i style={{ width: (i.progress ?? 0) + '%' }} /></div><div className="meta"><span>{i.progress ?? 0} %</span>{i.amount ? <span>{eur(i.amount)} HT</span> : null}{i.end && <time className={i.end < today() && i.state !== 'clos' ? 'err' : ''}>fin le {day(i.end)}</time>}</div>{bills && (b => <><div className="meta"><span>{b.count ? `Facturé ${eur(b.total)} TTC, encaissé ${eur(b.paid)}` : 'Rien de facturé'}</span>{b.left !== undefined && b.count > 0 && <span className={b.left < 0 ? 'err' : ''}>{b.left < 0 ? `${eur(-b.left)} HT au-dessus du marché` : `reste ${eur(b.left)} HT à facturer`}</span>}</div>{i.state !== 'etude' && ac.edit && <button className="link" onClick={() => forms.add('piece', { pk: 'facture', projectId: p.id, site: i.id, client: i.client ?? '', address: data.contacts.find(c => (c.org || c.name) === i.client)?.address, title: `Situation n° ${nextBill(data.money, i.id)}, ${i.title}`, lines: [{ t: `Situation de travaux n° ${nextBill(data.money, i.id)}, ${i.title}${i.ref ? `, marché ${i.ref}` : ''}`, q: 1, u: 'forfait', p: 0, v: 20 }] })}>Facturer</button>}</>)(billed(data, i.id, i.amount))}</>}{i.version && <div className="meta"><span className="pill">Version {i.version}</span></div>}</>} /></>
}
function Site({ p, to }: P) {
  if (p.by) return <div className="grid12"><div className="s12"><SiteCard p={p} full /></div></div>
  return <OwnSite p={p} to={to} />
}
const SupaMaybe = (x: { p: Project; onEdit(): void; onKeys(): void }) => useSupaWanted(x.p) ? <SupabaseCard {...x} /> : null
function OwnSite({ p, to }: Omit<P, 'forms'>) {
  const { patch, data } = useApp(), groups = auditFor(p), keys = groups.flatMap(g => g.items), ok = keys.filter(([k]) => p.audit?.includes(k)).length, m = useMeasure(p), ps = data.sync.find(x => x.id === 'ps-' + p.id && x.scores?.url === safeUrl(p.url))
  const flip = (k: string, label: string) => { const has = p.audit?.includes(k); patch('projects', p.id, { audit: has ? p.audit!.filter(x => x !== k) : [...p.audit ?? [], k] }, has ? `À revoir : ${label}` : `Contrôlé : ${label}`) }
  const info = [['Adresse', hostOf(p.url)], ['Hébergeur', p.host], ['Domaine acheté chez', p.registrar], ['Technologies', p.stack], ['Compte utilisé', p.account], ['Société', p.company], ['SIRET', p.siret]].filter(x => x[1])
  return <><div className="grid12">{p.url ? <div className="s12"><SiteCard p={p} full /></div> : <section className="card s12"><p className="quiet">Ajoute l’adresse du site pour le vérifier. <button className="link" onClick={() => to('modifier')}>Ajouter l’adresse</button></p></section>}
    <HubCard p={p} />
    {p.url && <section className="card s12"><header><h2>Mesure Google sur mobile</h2><button className="btn ghost" disabled={m.busy} onClick={m.run}>{m.busy ? 'Mesure en cours…' : ps ? 'Mesurer à nouveau' : 'Mesurer'}</button></header>{ps?.scores ? <><div className="scores">{([['Vitesse', ps.scores.performance], ['Accessibilité', ps.scores.accessibility], ['Bonnes pratiques', ps.scores.practices], ['Référencement', ps.scores.seo]] as const).map(([l, n]) => <div key={l}><b>{n}</b><span>{l}</span><span className={'pill ' + (n >= 90 ? 'good' : n >= 50 ? 'warn' : 'bad')}>{n >= 90 ? 'Bon' : n >= 50 ? 'À améliorer' : 'Faible'}</span></div>)}</div><p className="quiet end">Notes sur 100, mesurées {ago(ps.at)}. Elles varient un peu d’une mesure à l’autre.</p></> : <p className="quiet">Vitesse, accessibilité, bonnes pratiques et référencement, notés par Google PageSpeed. Compte jusqu’à une minute.</p>}</section>}
    <Card title={`Contrôle du site : ${ok} sur ${keys.length}`} span={7}><div className="meter"><i style={{ width: ok / keys.length * 100 + '%' }} /></div><div className="audit">{groups.map(g => <fieldset key={g.group}><legend>{g.group}</legend>{g.items.map(([k, l]) => <label key={k}><input type="checkbox" checked={!!p.audit?.includes(k)} onChange={() => flip(k, l)} />{l}</label>)}</fieldset>)}</div><p className="quiet end">C’est toi qui coches après vérification. Cette liste ne remplace pas un avis juridique.</p></Card>
    <Card title="Fiche technique" span={5} action={<button className="link" onClick={() => to('modifier')}>Modifier</button>}>{info.length ? <dl>{info.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl> : <p className="quiet">Hébergeur, domaine, technologies : tout au même endroit.</p>}</Card></div>
  <SiteFiche p={p} /></>
}
function Editor({ title, body, onSave }: { title?: string; body: string; onSave(t: string, b: string): void }) {
  const [t, setT] = useState(title ?? ''), [b, setB] = useState(body), ref = useRef({ t, b, onSave, was: (title ?? '') + '\0' + body })
  ref.current = { ...ref.current, t, b, onSave }
  const flush = () => { const r = ref.current, v = r.t + '\0' + r.b; if (v !== r.was) { r.was = v; r.onSave(r.t, r.b) } }
  // Note changée sur un autre appareil : reprise ici tant qu'aucune saisie n'est en cours
  useEffect(() => { const r = ref.current, n = (title ?? '') + '\0' + body; if (n !== r.was && r.t + '\0' + r.b === r.was) { r.was = n; setT(title ?? ''); setB(body) } }, [title, body])
  useEffect(() => { const x = setTimeout(flush, 800); return () => clearTimeout(x) }, [t, b])
  useEffect(() => { const h = () => flush(); addEventListener('pagehide', h); return () => { removeEventListener('pagehide', h); flush() } }, [])
  return <div className="editor">{title !== undefined && <input aria-label="Titre de la note" placeholder="Titre" value={t} onChange={e => setT(e.target.value)} />}<textarea className="notes" aria-label="Texte de la note" placeholder="Écris ici. C’est enregistré tout seul." value={b} onChange={e => setB(e.target.value)} /></div>
}
function Notes({ p }: P) {
  const { data, save, patch, remove } = useApp(), l = data.notes.filter(n => n.projectId === p.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [sel, setSel] = useState(() => { const w = wanted.note; wanted.note = ''; return w || l[0]?.id || 'memo' }), [del, setDel] = useState(false), n = l.find(x => x.id === sel)
  useEffect(() => { const f = () => { if (wanted.note) { setSel(wanted.note); wanted.note = '' } }; addEventListener('yak-note', f); return () => removeEventListener('yak-note', f) }, [])
  const add = () => { const now = new Date().toISOString(), x: Note = { id: newId(), projectId: p.id, title: '', body: '', createdAt: now, updatedAt: now }; save('notes', x); setSel(x.id) }
  return <div className="notesgrid"><section className="card"><button className="btn" onClick={add}><Plus size={17} />Nouvelle note</button><ul className="plist">{l.map(x => <li key={x.id}><button aria-pressed={x.id === sel} onClick={() => setSel(x.id)}><b>{x.title || 'Sans titre'}</b><small>{at(x.updatedAt)}</small></button></li>)}<li><button aria-pressed={!n} onClick={() => setSel('memo')}><b>Mémo du projet</b><small>Toujours là</small></button></li></ul></section>
    <section className="card">{n ? <><div className="corner"><IconBtn icon={Trash2} danger label="Supprimer la note" onClick={() => setDel(true)} /></div><Editor key={n.id} title={n.title} body={n.body} onSave={(title, body) => patch('notes', n.id, { title, body, updatedAt: new Date().toISOString() })} /></> : <Editor key="memo" body={p.notes ?? ''} onSave={(_, notes) => patch('projects', p.id, { notes })} />}</section>
    {del && n && <Confirm title="Supprimer la note ?" text={`« ${n.title || 'Sans titre'} » sera supprimée.`} action="Supprimer" onClose={() => setDel(false)} onYes={() => { setSel('memo'); setTimeout(() => remove([['notes', n.id]], 'Note supprimée'), 50) }} />}</div>
}
/** L'expert du dossier : un chat direct qui ne cherche que dans ce projet */
function ExpertPage({ p }: { p: Project }) {
  const { data } = useApp(), [setup, setSetup] = useState(false), ag = expertOf(p, data), ideas = { amazon: ['Quels produits dois-je recommander, et combien ?', 'Quels produits me rapportent le moins ?'], boutique: ['Où en sont les ventes et les stocks ?', 'Que dois-je corriger en premier ?'], btp: ['Fais le point sur les factures et les chantiers', 'Quelles pièces manquent au dossier ?'], app: ['Quels bugs corriger avant la prochaine version ?', 'Résume les derniers changements'], site: ['Que reste-t-il à faire avant la mise en ligne ?', 'Que manque-t-il sur le site ?'], autre: ['Fais le point sur ce dossier', 'Que dois-je faire cette semaine ?'] }[p.kind ?? 'site']
  return <><ChatPanel key={p.id} agent={ag} project={p} face={KIND_ICON[p.kind ?? 'site']} ideas={[...ideas, 'Quoi de neuf depuis une semaine ?']} onSetup={() => setSetup(true)} />{setup && <AgentForm item={ag} expert onClose={() => setSetup(false)} />}</>
}

export function ProjectPage({ id, page, forms }: { id: string; page: Page; forms: Forms }) {
  const { project, data, go, remove, store, access, view, team } = useApp(), ac = access(id), [sharing, setSharing] = useState(false), copy = useCopy(), p = project(id) ?? data.projects.find(x => id.startsWith(x.id + '-')), [edit, setEdit] = useState(false), [del, setDel] = useState(false), last = useRef<Record<string, Page>>({}), bar = useRef<HTMLElement>(null)
  useEffect(() => { const b = bar.current, a = b?.querySelector<HTMLElement>('[aria-current]'); if (b && a) b.scrollLeft = a.offsetLeft - b.clientWidth / 2 + a.offsetWidth / 2; const s = document.querySelector<HTMLElement>('.subtabs'), on = s?.querySelector<HTMLElement>('[aria-current]'); if (s && on) s.scrollLeft = on.offsetLeft - s.offsetLeft - s.clientWidth / 2 + on.offsetWidth / 2 }, [page, id])
  if (!p) return <Empty action={<button className="btn" onClick={() => go('accueil')}>Retour à l’accueil</button>}>Ce projet n’existe plus.</Empty>
  const pages = ac.pages ?? pagesOf(p), cur = pages.includes(page) ? page : 'apercu', url = safeUrl(p.url)
  const n0 = team?.shares.filter(s => s.projectId === id && s.ownerId === team.me.id).length ?? 0, groups = GROUPS.map(([g, l]) => [g, l.filter(x => pages.includes(x))] as [string, Page[]]).filter(g => g[1].length), here = groups.find(g => g[1].includes(cur))!, al = alerts(data, today()).filter(a => a.projectId === id && a.level === 'urgent'), mine = (l: { projectId?: string }[]) => l.filter(x => x.projectId === id).length
  last.current[here[0]] = cur
  const count = (x: Page) => x === 'taches' ? mine(data.tasks.filter(t => !t.done)) : x === 'bugs' ? mine(data.items.filter(i => i.type === 'bug' && i.state !== 'corrige')) : x === 'fichiers' ? mine(data.docs) : x === 'mail' ? data.sync.filter(s => s.mail && s.projectId === id).reduce((n, s) => n + s.mail!.unread, 0) : x === 'contacts' ? mine(data.contacts) : x === 'notes' ? mine(data.notes) : x === 'produits' ? mine(data.items.filter(i => i.type === 'produit')) : x === 'amazon' ? mine(data.items.filter(i => i.type === 'offre')) : x === 'chantiers' ? mine(data.items.filter(i => i.type === 'chantier')) : x === 'acces' ? mine(data.secrets) : x === 'devis' ? mine(data.items.filter(i => i.type === 'piece')) : x === 'materiel' ? mine(data.items.filter(i => i.type === 'materiel')) : 0
  const to = (x: Page | 'modifier') => x === 'modifier' ? setEdit(true) : go(`projet/${id}/${x}`), props = { p, forms, to }
  const linked = LINKED.flatMap(c => (data[c] as { id: string; projectId?: string }[]).filter(x => c === 'checks' ? x.id === id : x.projectId === id).map(x => [c, x.id] as [Coll, string]))
  return <>
    <header className={cur === 'apercu' ? 'hero' : 'hero slim2'}><AppIcon p={p} size={84} /><div className="grow"><h1>{p.name}</h1><p className="lead">{p.description || KINDS[p.kind ?? 'site'].label}</p><p className="tags"><span className={p.status === 'actif' ? 'pill good' : 'pill'}>{STATUS[p.status]}</span><span className="pill">{KINDS[p.kind ?? 'site'].label}</span></p></div>
      <div className="btns">{ac.mine && <LaunchButton p={p} onBrief={() => copy(brief(p, data, today()), 'Résumé du projet')} onEdit={() => setEdit(true)} onKeys={() => to('acces')} />}{url && <a className="btn ghost" href={url} target="_blank" rel="noopener noreferrer"><ExternalLink size={17} aria-hidden />{hostOf(url)}</a>}{ac.mine && <><button className="btn ghost" onClick={() => setSharing(true)}><Users size={17} />Partager{n0 > 0 && <span className="cntu soft">{n0}</span>}</button><button className="btn ghost" onClick={() => setEdit(true)}><Pencil size={17} />Modifier</button></>}</div></header>
    <SharedBar p={p} />
    <Glass className="tabs"><nav ref={bar} aria-label={'Rubriques de ' + p.name}>{groups.map(([g, l]) => <a key={g} href={`#projet-${id}-${l[0]}`} aria-current={l.includes(cur) ? 'true' : undefined} onClick={e => { e.preventDefault(); to(l.includes(cur) ? cur : last.current[g] ?? l[0]) }}>{(I => I && <I size={16} aria-hidden />)(TABS[g])}{g}{(n => n > 0 && <span className="cntu">{n}</span>)(al.filter(a => l.includes(a.page as Page)).length)}</a>)}</nav>{ac.mine && <button className="icon" aria-label="Choisir les pages du dossier" title="Choisir les pages" onClick={() => setEdit(true)}><SlidersHorizontal size={18} /></button>}</Glass>
    {here[1].length > 1 && <nav className="subtabs" aria-label={here[0]}>{here[1].map(x => { const n = count(x); return <a key={x} href={`#projet-${id}-${x}`} aria-current={x === cur ? 'page' : undefined} onClick={e => { e.preventDefault(); to(x) }}>{PAGES[x]}{n > 0 && <span>{n}</span>}</a> })}</nav>}
    <div className={ac.edit ? 'pagebody' : 'pagebody ro'} key={cur + (view ? 'v' : '')}>{cur === 'apercu' ? ac.mine ? <Overview {...props} /> : <SharedOverview p={p} forms={forms} to={to} /> : cur === 'assistant' ? <ExpertPage p={p} /> : cur === 'importer' ? <ImportPage key={p.id} p={p} /> : cur === 'reseaux' ? <SocialPage p={p} forms={forms} /> : cur === 'bugs' ? <BugsPage p={p} forms={forms} onCode={() => to('code')} extra={<BugFiche p={p} />} /> : cur === 'amazon' ? <AmazonPage p={p} forms={forms} /> : cur === 'taches' ? <TaskBoard forms={forms} projectId={id} /> : cur === 'calendrier' ? <><Calendar forms={forms} projectId={id} /><h2 className="sub">Échéances du projet</h2><List coll="deadlines" forms={forms} projectId={id} /></> : cur === 'argent' ? <MoneyPage forms={forms} projectId={id} /> : cur === 'fichiers' ? <ProjectFiles key={p.id} p={p} forms={forms} onEdit={() => setEdit(true)} /> : cur === 'produits' ? <Products {...props} /> : cur === 'devis' ? <PiecesPage projectId={id} /> : cur === 'materiel' ? <MaterielPage p={p} forms={forms} /> : cur === 'chantiers' ? <ItemBoard {...props} type="chantier" /> : cur === 'feuille' ? <ItemBoard {...props} type="fonction" /> : cur === 'ventes' ? <SalesPage p={p} /> : cur === 'code' ? <><div className="grid12 lower"><LocalCard key={p.local} p={p} onEdit={() => setEdit(true)} onSettings={() => go('reglages')} /></div><CodeFiche p={p} /><CodePage p={p} forms={forms} /></> : cur === 'base' ? <ProjectBase p={p} /> : cur === 'infra' ? <InfraPage {...props} extra={<SupaMaybe p={p} onEdit={() => setEdit(true)} onKeys={() => to('acces')} />} more={<TechFiche p={p} />} /> : cur === 'societe' ? <CompanyPage p={p} forms={forms} /> : cur === 'site' ? <Site {...props} /> : cur === 'mail' ? <Suspense fallback={null}><MailPage projectId={id} /></Suspense> : cur === 'contacts' ? <ContactsPage key={p.id} projectId={id} forms={forms} /> : cur === 'acces' ? <SecretList projectId={id} /> : cur === 'notes' ? <Notes {...props} /> : <><History ps={[p]} /><button className="link red" onClick={() => setDel(true)}><Trash2 size={16} />Supprimer ce projet</button></>}</div>
    {sharing && <ShareModal p={p} onClose={() => setSharing(false)} />}{edit && <ProjectForm item={p} onClose={() => setEdit(false)} onDelete={() => { setEdit(false); setDel(true) }} />}
    {del && <Confirm title={`Supprimer ${p.name} ?`} text={`Le projet et ses ${linked.length} éléments liés seront supprimés. « Annuler » les remet, sauf les partages et l’historique de surveillance. Pour le garder, mets-le plutôt en pause.`} action="Tout supprimer" onClose={() => setDel(false)}
      onYes={() => { data.docs.filter(d => d.projectId === id && d.path).forEach(d => store.removeFile?.(d.path!).catch(() => {})); if (data.sync.some(x => x.id === 'df-' + id)) store.publish?.(id, null).catch(() => {}); go('accueil'); remove([['projects', id], ...linked, ...data.agents.filter(a => a.id === 'p-' + id).map(a => ['agents', a.id] as [Coll, string]), ...data.chats.filter(c => c.agentId === 'p-' + id).map(c => ['chats', c.id] as [Coll, string])], 'Projet supprimé') }} />}
  </>
}
