import { useState } from 'react'
import { Wrench, Bot, Building2, CalendarClock, CircleAlert, CircleCheck, Clock, CreditCard, DatabaseBackup, ExternalLink, FileText, Globe, HardHat, KeyRound, LayoutGrid, List, Mail, Megaphone, Plus, ReceiptText, Search, ShieldAlert, Truck, Users, type LucideIcon } from 'lucide-react'
import { newId, useApp } from '../ctx'
import { fromFacts } from '../lib/known'
import { BulkAdd } from './ProjectForm'
import { AppIcon, Card, EV_LABEL, useOpenEvent } from '../parts'
import { day, Empty, eur, IconBtn, Segment, useKept, useMedia, when, type Forms } from '../ui'
import { alerts, unique } from '../lib/alerts'
import { routeOf } from './Todo'
import { Invites, ShareModal } from './Share'
import { infoOf } from './Info'
import { fold } from '../lib/quick'
import { KINDS, STATUS, type Coll, type Project, type Status } from '../types'
import { ago, addDays, daysBetween, events, parse, today, type Event } from '../lib/logic'
import { RunPill, ghOf } from '../bits'

/** Informations lues sur les sites, à ajouter d'un clic aux dossiers existants */
function Found() {
  const { data, store, toast, demo } = useApp(), [open, setOpen] = useState(false), [busy, setBusy] = useState(false), l = demo ? [] : fromFacts(data, newId, new Date().toISOString())
  if (!l.length) return null
  async function go() { setBusy(true); try { const seen = new Set<string>(), old = l.flatMap(x => x.ops.filter(o => o.part).map(o => ({ id: o.id, was: Object.fromEntries(Object.keys(o.part!).map(k => [k, (x.p as Record<string, any>)[k]])) }))), made: [Coll, string][] = []; for (const { ops } of l) for (const o of ops) { if (seen.has(o.coll + o.id)) continue; seen.add(o.coll + o.id); if (o.part) await store.patch(o.coll, o.id, o.part as never); else { await store.save(o.coll, { ...o.item, id: o.id } as never); made.push([o.coll, o.id]) } } toast(`${l.length} dossiers complétés`, false, () => Promise.all([store.remove(made), ...old.map(o => store.patch('projects', o.id, o.was as Partial<Project>))]).then(() => toast('Annulé'))) } catch (e) { toast((e as Error).message, true) } finally { setBusy(false) } }
  return <section className="card gapb"><header><h2>Trouvé sur tes sites</h2><span className="btns"><button className="btn ghost sm" onClick={() => setOpen(!open)}>{open ? 'Masquer' : 'Voir'} le détail</button><button className="btn sm" disabled={busy} onClick={go}>{busy ? 'Écriture…' : 'Compléter mes dossiers'}</button></span></header><p className="quiet">Descriptions, liens, contacts, offres et points à corriger de {l.map(x => x.p.name).join(', ')}. Rien de ce que tu as rempli ne change.</p>{open && <ul className="mini">{l.map(({ p, ops }) => <li key={p.id}><AppIcon p={p} size={28} /><span className="grow">{p.name}<small>{ops.map(o => o.label).join(', ')}</small></span></li>)}</ul>}</section>
}
export const FIRST_SITES = 'DCR\nplele.fr\nrytu.fr\nvanderksas.fr\nbearpop.fr'
const ICON: Record<Event['kind'], LucideIcon> = { task: CircleCheck, deadline: CalendarClock, payment: CreditCard, chantier: HardHat, backup: DatabaseBackup, secret: KeyRound, domain: Globe, invoice: ReceiptText, kbis: Building2, litige: ShieldAlert, achat: Truck, mail: Mail, post: Megaphone, doc: FileText, rdv: CalendarClock, materiel: Wrench }
const RANK: Status[] = ['actif', 'encours', 'idee', 'pause'], SORTS = { urgence: 'Urgence d’abord', nom: 'Nom', activite: 'Activité récente', resultat: 'Résultat du mois' }
/** Tout ce qui arrive, lisible sans légende : une frise par projet, ou une liste par période */
function Planning({ ps, all, loose, forms }: { ps: Project[]; all: Event[]; loose: boolean; forms: Forms }) {
  const { go, project } = useApp(), now = today(), open = useOpenEvent(forms), narrow = useMedia('(max-width:900px)'), [kept, setView] = useKept<'frise' | 'liste'>('yvpro-planning', 'frise', ['frise', 'liste']), [weeks, setWeeks] = useKept<'4' | '12'>('yvpro-semaines', '4', ['4', '12']), view = narrow ? 'liste' : kept
  const [more, setMore] = useState(false), span = +weeks * 7, end = addDays(now, span), W = .185, ids = new Set(ps.map(p => p.id)), mine = all.filter(e => e.date <= end && (ids.has(e.projectId ?? '') || loose && !project(e.projectId)))
  const ticks = Array.from({ length: span }, (_, i) => i).filter(i => parse(addDays(now, i)).getDay() === 1).filter((_, i) => weeks === '4' || i % 2 === 0)
  // Une étiquette occupe W de la frise ; près du bord droit, elle s'étend vers la gauche
  const place = (ev: Event[]) => { const rows: [number, number][][] = []; return ev.map(e => { const x = Math.max(0, daysBetween(now, e.date)) / span, flip = x > 1 - W, a = flip ? Math.max(0, x - W) : x, b = a + W; let l = rows.findIndex(r => r.every(([p, q]) => b <= p || a >= q)); if (l < 0) l = rows.push([]) - 1; rows[l].push([a, b]); return { e, a, l, flip } }) }
  const lane = (p?: Project) => {
    const ev = place(mine.filter(e => p ? e.projectId === p.id : !project(e.projectId))); if (!ev.length) return null
    return <div key={p?.id ?? 'none'} className="lane" style={{ ['--c' as string]: p?.color ?? '#7B7F89' }}><div className="who">{p ? <button onClick={() => go('projet/' + p.id)}><AppIcon p={p} size={24} />{p.name}</button> : 'Sans projet'}</div>
      <div className="track" style={{ height: Math.max(...ev.map(x => x.l + 1)) * 32 + 14 }}>{ticks.map(t => <s key={t} style={{ left: t / span * 100 + '%' }} />)}{ev.map(({ e, a, l, flip }) => { const I = ICON[e.kind]; return <button key={e.key} className={`ev${e.date < now ? ' late' : ''}${flip ? ' flip' : ''}`} style={{ left: a * 100 + '%', width: `calc(${W * 100}% - 4px)`, top: l * 32 + 8 }} title={`${EV_LABEL[e.kind]} : ${e.title}, ${when(e.date)}`} onClick={() => open(e)}><I size={14} aria-hidden /><span>{e.title}<span className="sr">, {when(e.date)}</span></span></button> })}</div></div>
  }
  const week = addDays(now, 7), month = addDays(now, 30), groups = ([['En retard', mine.filter(e => e.date < now)], ['Cette semaine', mine.filter(e => e.date >= now && e.date < week)], ['Dans le mois', mine.filter(e => e.date >= week && e.date < month)], ['Plus tard', mine.filter(e => e.date >= month)]] as [string, Event[]][]).filter(g => g[1].length)
  const idle = ps.filter(p => !mine.some(e => e.projectId === p.id))
  return <section className="card s12 planning" aria-label="Planning"><header><h2>Planning</h2><span className="btns"><Segment label="Période" value={weeks} onChange={v => setWeeks(v as '4')} options={{ 4: '4 semaines', 12: '12 semaines' }} />{!narrow && <Segment label="Présentation du planning" value={view} onChange={v => setView(v as 'frise')} options={{ frise: 'Frise', liste: 'Liste' }} />}</span></header>
    {!mine.length ? <p className="quiet">Rien de prévu sur cette période.</p> : view === 'frise' ? <><div className="lane head" aria-hidden><div /><div className="track">{(!ticks[0] || ticks[0] / span > .11) && <span style={{ left: 0 }}>Aujourd’hui</span>}{ticks.filter(t => t && t / span < .95).map(t => <span key={t} style={{ left: t / span * 100 + '%' }}>{parse(addDays(now, t)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' })}</span>)}</div></div>{ps.map(lane)}{loose && lane()}</>
      : <div className="periods">{groups.map(([t, l]) => <div key={t}><h3 className={t === 'En retard' ? 'err' : ''}>{t}<span>{l.length}</span></h3><ul className="mini">{l.slice(0, more ? 99 : 6).map(e => { const I = ICON[e.kind], p = project(e.projectId); return <li key={e.key} style={{ ['--c' as string]: p?.color ?? '#7B7F89' }}><I size={17} aria-hidden /><button className="grow" onClick={() => open(e)}>{e.title}<small>{p?.name ?? 'Sans projet'}{!!e.amount && `, ${eur(e.amount)}`}</small></button><time className={e.date < now ? 'err' : ''}>{when(e.date)}</time></li> })}</ul>{l.length > 6 && !more && <button className="link" onClick={() => setMore(true)}>Voir les {l.length - 6} autres</button>}</div>)}</div>}
    {idle.length > 0 && mine.length > 0 && <p className="quiet idle0">Rien de prévu pour {idle.map(p => p.name).join(', ')}.</p>}</section>
}

export function Home({ forms, onNew }: { forms: Forms; onNew(): void }) {
  const { data, team, go } = useApp(), now = today(), open = useOpenEvent(forms), [shareP, setShareP] = useState<Project | null>(null), [show, setShow] = useState('all'), [q, setQ] = useState(''), [sort, setSort] = useKept<keyof typeof SORTS>('yvpro-tri', 'urgence', Object.keys(SORTS)), [view, setView] = useKept<'cartes' | 'liste'>('yvpro-projets', 'cartes', ['cartes', 'liste'])
  if (!data.projects.length && team?.me.role === 'invite') return <><header className="page"><h1>Projets</h1></header><Invites /><Empty>Aucun dossier partagé avec toi pour l’instant. Dès que quelqu’un t’en ouvre un, il apparaît ici.</Empty></>
  if (!data.projects.length) return <><Invites /><div className="card first"><h1>Commence par lier tes projets</h1><p>{team ? 'Écris-les un par ligne : une adresse, ou juste un nom.' : 'J’ai déjà mis ceux que tu m’as donnés. Ajoute les autres à la suite, un par ligne : une adresse, ou juste un nom.'}</p><BulkAdd initial={team ? '' : FIRST_SITES} /></div></>
  const all = events(data, now, addDays(now, 84)), al = alerts(data, now)
  const info = data.projects.map(p => infoOf(p, data, now, al, all))
  const need = info.filter(x => x.urgent.length || x.site?.[0] === 'bad'), used = RANK.filter(s => data.projects.some(p => p.status === s)), words = fold(q).split(/\s+/).filter(Boolean), nU = unique(al).filter(a => a.level === 'urgent').length
  const cur = show === 'todo' && !need.length || show !== 'all' && show !== 'todo' && !used.includes(show as Status) ? 'all' : show
  const cards = info.filter(x => (cur === 'all' || (cur === 'todo' ? need.includes(x) : x.p.status === cur)) && words.every(w => fold(`${x.p.name} ${x.p.url ?? ''} ${KINDS[x.p.kind ?? 'site'].label}`).includes(w)))
    .sort((a, b) => (sort === 'urgence' ? Number(a.p.status === 'pause') - Number(b.p.status === 'pause') || b.urgent.length - a.urgent.length || b.mine.length - a.mine.length : sort === 'activite' ? b.last.localeCompare(a.last) : sort === 'resultat' ? b.net - a.net : 0) || a.p.name.localeCompare(b.p.name))
  const pushes = info.flatMap(({ p }) => { const g = ghOf(data.sync, p)?.github; return g ? [{ p, g }] : [] }).sort((a, b) => b.g.pushedAt.localeCompare(a.g.pushedAt)), filters = { all: `Tous ${info.length}`, ...(need.length && need.length < info.length && { todo: `À traiter ${need.length}` }), ...(used.length > 1 && Object.fromEntries(used.map(s => [s, `${STATUS[s]} ${data.projects.filter(p => p.status === s).length}`]))) }
  return <>
    <header className="page"><div><h1>Projets</h1><p className="lead">{day(now, true).replace(/^./, c => c.toUpperCase())}. {nU ? `${nU} urgence${nU > 1 ? 's' : ''}${need.length ? ` dans ${need.length} projet${need.length > 1 ? 's' : ''}` : ''}.` : 'Aucune urgence.'}</p></div>{team?.me.role !== 'invite' && <button className="btn" onClick={onNew}><Plus size={17} />Nouveau projet</button>}</header>
    <Invites />
    <Found />
    <div className="tools pbar">{Object.keys(filters).length > 1 && <Segment label="Projets affichés" value={cur} onChange={setShow} options={filters} />}
      <span className="btns">{info.length > 6 && <span className="filter"><label className="fsearch"><Search size={16} aria-hidden /><input type="search" aria-label="Chercher un projet" placeholder="Chercher un projet" value={q} onChange={e => setQ(e.target.value)} /></label></span>}<select className="slim" aria-label="Trier les projets" value={sort} onChange={e => setSort(e.target.value as 'nom')}>{Object.entries(SORTS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
        <span className="segment icons" role="group" aria-label="Présentation des projets">{([['cartes', 'Cartes', LayoutGrid], ['liste', 'Liste', List]] as const).map(([k, l, I]) => <button key={k} aria-pressed={view === k} aria-label={l} title={l} onClick={() => setView(k)}><I size={17} aria-hidden /></button>)}</span></span></div>
    <div className={view === 'liste' ? 'pcards aslist' : 'pcards'}>{cards.map(({ p, mine, urgent, facts, site, next }) => {
      const a = urgent[0] ?? mine.find(x => x.level === 'soon'), ev = a ? a.event && all.find(e => e.key === a.event) : next, I = urgent.length ? CircleAlert : Clock, rest = mine.length - 1, text = a?.text ?? next?.title, date = a ? a.date : next?.date, url = p.url && (/^https?:\/\//.test(p.url) ? p.url : `https://${p.url}`)
      return <article key={p.id} className="pcard card" style={{ ['--c' as string]: p.color }}>
        <div className="phead"><AppIcon p={p} size={44} /><div className="grow"><h2><button className="cover" onClick={() => go('projet/' + p.id)}>{p.name}</button></h2><small>{p.by ? `Partagé par ${p.by}` : KINDS[p.kind ?? 'site'].label}{p.status !== 'actif' && `, ${STATUS[p.status].toLowerCase()}`}</small></div>{site && <button className={'state0 ' + site[0]} onClick={() => go(`projet/${p.id}/site`)}><i aria-hidden />{site[1]}</button>}</div>
        <div className={'pnext' + (urgent.length ? ' urgent' : '')}>{text ? <><I size={17} aria-hidden /><button className="grow" onClick={() => ev ? open(ev) : a && go(routeOf(a))}>{text}</button><span className="pdate">{date && <time className={date < now ? 'err' : ''}>{when(date)}</time>}</span></> : <><CircleCheck size={17} aria-hidden /><span className="grow">Rien à traiter</span><span className="pdate" /></>}</div>
        <div className="pfacts">{facts.slice(0, 3).map(f => <button key={f.l} onClick={() => go(`projet/${p.id}${f.to && '/' + f.to}`)}><span>{f.l}</span><b>{f.v}</b><small className={f.bad ? 'err' : ''}>{f.s}</small></button>)}</div>
        <div className="pfoot">{rest > 0 && a ? <button className="link" onClick={() => go('projet/' + p.id)}>{rest} autre{rest > 1 ? 's' : ''} alerte{rest > 1 ? 's' : ''}</button> : <span />}<span className="acts"><IconBtn icon={Plus} label={'Ajouter une tâche à ' + p.name} onClick={() => forms.add('tasks', { projectId: p.id })} />{!p.by && <><IconBtn icon={Users} label={'Partager ' + p.name} onClick={() => setShareP(p)} /><IconBtn icon={Bot} label={'Demander à l’expert de ' + p.name} onClick={() => go(`projet/${p.id}/assistant`)} /></>}{url && <a className="icon" href={url} target="_blank" rel="noreferrer" aria-label={'Ouvrir le site de ' + p.name} title="Ouvrir le site"><ExternalLink size={18} /></a>}</span></div></article> })}</div>
    {shareP && <ShareModal p={shareP} onClose={() => setShareP(null)} />}{!cards.length && <p className="quiet gapb">Aucun projet ne correspond.</p>}
    <div className="grid12">
      <Planning ps={cards.map(x => x.p)} all={all} loose={cur === 'all' && !q} forms={forms} />
      {pushes.length > 0 && <Card title="Derniers push" span={12} onOpen={() => go('github')}><ul className="mini wraps">{pushes.slice(0, 4).map(({ p, g }) => <li key={p.id}><AppIcon p={p} size={32} /><button className="grow" onClick={() => go(`projet/${p.id}/code`)}>{g.commits[0]?.msg ?? 'Dépôt vide'}<small>{p.name}{g.commits[0] && `, par ${g.commits[0].by}`}</small></button><RunPill run={g.run} /><time>{ago(g.pushedAt)}</time></li>)}</ul></Card>}
    </div></>
}
