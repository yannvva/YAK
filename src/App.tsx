import { Fragment, lazy, Suspense, type ComponentType, useDeferredValue, useEffect, useRef, useState } from 'react'
import { ReceiptText, Activity, AtSign, Bot, ChevronDown, Moon, HardDrive, Mail as MailI, Megaphone, Building2, CalendarDays, CircleCheck, CreditCard, FileText, GitBranch, History as HistoryI, LayoutDashboard, LayoutGrid, KeyRound, Lock, ExternalLink, CloudOff, Menu, Plus, Search, Settings as Gear, SunMoon, UserCog as Users2, Users, X, type LucideIcon } from 'lucide-react'
import LOGO from './tete.webp'
import { Idle, sleepNow } from './pages/Idle'
import { hashOf, useApp } from './ctx'
import { Glass } from './Glass'
import { AppIcon, Calendar, KIND_ICON } from './parts'
import { Dashboard } from './pages/Dashboard'
import type { Account } from './pages/Settings'
import { QuickHint, useQuickAdd } from './bits'
import { EntityForm, Modal, useFilter, useForms, type FormColl, type Forms } from './ui'
import { KINDS, type Page } from './types'
import { fold, quickTask } from './lib/quick'
import { applyTheme } from './theme'
import { openNote } from './lib/pick'
import { alerts } from './lib/alerts'
import { search, today, type Hit } from './lib/logic'
import { launches } from './lib/services'

// Chaque grande page se charge à part ; les autres suivent pendant que l'ordinateur ne fait rien
const LATER: (() => Promise<unknown>)[] = []
function later<K extends string, T extends Record<K, ComponentType<any>>>(f: () => Promise<T>, k: K) { LATER.push(f); return lazy(() => f().then(m => ({ default: m[k] }))) as unknown as T[K] }
const Home = later(() => import('./pages/Home'), 'Home'), List = later(() => import('./pages/Lists'), 'List'), ListPage = later(() => import('./pages/Lists'), 'ListPage'), MoneyPage = later(() => import('./pages/Lists'), 'MoneyPage'), TasksPage = later(() => import('./pages/Tasks'), 'TasksPage')
const PiecesPage = later(() => import('./pages/Pieces'), 'PiecesPage')
const GithubPage = later(() => import('./pages/Code'), 'GithubPage')
const SocialPage = later(() => import('./pages/Social'), 'SocialPage')
const Monitor = later(() => import('./pages/Monitor'), 'Monitor')
const TeamPage = later(() => import('./pages/Team'), 'TeamPage')
const AgentsPage = later(() => import('./pages/Agents'), 'AgentsPage')
const CompaniesPage = later(() => import('./pages/Company'), 'CompaniesPage')
const History = later(() => import('./pages/History'), 'History')
const CreateMenu = later(() => import('./pages/Create'), 'CreateMenu')
const DiffusionPage = later(() => import('./pages/Diffusion'), 'DiffusionPage')
const DrivePage = later(() => import('./pages/Drive'), 'DrivePage')
const MailPage = later(() => import('./pages/Mail'), 'MailPage')
const ProjectForm = later(() => import('./pages/ProjectForm'), 'ProjectForm')
const People = later(() => import('./pages/Project'), 'People'), ProjectPage = later(() => import('./pages/Project'), 'ProjectPage')
const Settings = later(() => import('./pages/Settings'), 'Settings')
const SecretModal = later(() => import('./pages/Vault'), 'SecretModal'), VaultPage = later(() => import('./pages/Vault'), 'VaultPage')

type Nav = [string, string, LucideIcon]
const MAIN: Nav[] = [['dashboard', 'Dashboard', LayoutDashboard], ['agents', 'Agents', Bot], ['accueil', 'Projets', LayoutGrid], ['taches', 'Tâches', CircleCheck], ['calendrier', 'Calendrier', CalendarDays], ['argent', 'Argent', CreditCard], ['mail', 'Mail', MailI]]
const MORE: Nav[] = [['coffre', 'Accès et clés', KeyRound], ['reseaux', 'Réseaux sociaux', AtSign], ['contacts', 'Contacts et mails', Users], ['societes', 'Sociétés', Building2], ['devis', 'Devis et factures', ReceiptText], ['documents', 'Documents', FileText], ['drive', 'Google Drive', HardDrive], ['github', 'GitHub', GitBranch], ['diffusion', 'Diffusion', Megaphone], ['surveillance', 'Surveillance', Activity], ['historique', 'Historique', HistoryI]]
const TEAM: Nav = ['equipe', 'Utilisateurs', Users2]
/** Pages d'un invité : seulement ce qui a un sens avec des dossiers reçus */
const GUEST = ['dashboard', 'accueil', 'taches', 'calendrier', 'documents', 'contacts', 'reseaux', 'surveillance', 'equipe', 'reglages'], CORE = ['dashboard', 'accueil', 'taches', 'calendrier', 'equipe', 'historique', 'reglages', 'projet', 'echeances', 'emails']
const NAV: Nav[] = [...MAIN, ...MORE, ['reglages', 'Réglages', Gear]]
type Line = { key: string; group: string; title: string; sub?: string; icon?: LucideIcon; url?: string; run?(): void }
/** Barre de commande : chercher, ouvrir, créer, sans quitter le clavier */
function Finder({ onClose, onSecret, onProject, forms }: { onClose(): void; onSecret(id: string): void; onProject(): void; forms: Forms }) {
  const { data, go, vault, setVault, toast, setCreating } = useApp(), [typed, setQ] = useState(''), q = useDeferredValue(typed), [i, setI] = useState(0), box = useRef<HTMLDivElement>(null), add = useQuickAdd(), t = q.trim(), words = fold(t).split(/\s+/).filter(Boolean), has = (s: string) => words.every(w => fold(s).includes(w)), then = (f: () => void) => () => { onClose(); f() }
  const acts: Line[] = [
    { key: 'a1', group: 'Actions', title: 'Nouvelle tâche', icon: Plus, run: then(() => forms.add('tasks')) }, { key: 'a2', group: 'Actions', title: 'Nouvelle facture à encaisser', icon: Plus, run: then(() => forms.add('money', { kind: 'income', open: true })) }, { key: 'a3', group: 'Actions', title: 'Nouvelle dépense', icon: Plus, run: then(() => forms.add('money')) },
    { key: 'a0', group: 'Actions', title: 'Tout ce que je peux créer', icon: Plus, run: then(() => setCreating('')) }, { key: 'a9', group: 'Actions', title: 'Noter un bug', icon: Plus, run: then(() => forms.add('bug')) }, { key: 'a11', group: 'Actions', title: 'Nouveau devis', icon: Plus, run: then(() => forms.add('piece')) }, { key: 'a12', group: 'Actions', title: 'Nouveau rendez-vous', icon: Plus, run: then(() => forms.add('rdv')) }, { key: 'a4', group: 'Actions', title: 'Nouvelle échéance', icon: Plus, run: then(() => forms.add('deadlines')) }, { key: 'a5', group: 'Actions', title: 'Nouveau contact', icon: Plus, run: then(() => forms.add('contacts')) }, { key: 'a6', group: 'Actions', title: 'Nouveau projet', icon: Plus, run: then(onProject) },
    { key: 'a7', group: 'Actions', title: 'Thème clair ou sombre', icon: SunMoon, run: then(() => applyTheme((document.documentElement.dataset.theme ?? (matchMedia('(prefers-color-scheme:dark)').matches ? 'dark' : 'light')) === 'dark' ? 'light' : 'dark')) }, { key: 'a10', group: 'Actions', title: 'Mettre en veille', icon: Moon, run: then(sleepNow) }, ...(vault ? [{ key: 'a8', group: 'Actions', title: 'Verrouiller le coffre', icon: Lock, run: then(() => { setVault(null); toast('Coffre verrouillé') }) }] : [])]
  const lines: Line[] = !t ? [...[...data.projects].sort((a, b) => a.name.localeCompare(b.name)).slice(0, 8).map(p => ({ key: p.id, group: 'Projets', title: p.name, sub: KINDS[p.kind ?? 'site'].label, icon: KIND_ICON[p.kind ?? 'site'], run: then(() => go('projet/' + p.id)) })), ...acts]
    : [...data.projects.flatMap(p => launches(p).filter(l => has(`${p.name} ${l.label}`)).map((l, k) => ({ key: p.id + k, group: 'Ouvrir', title: `${p.name} : ${l.label}`, sub: l.sub, icon: ExternalLink, url: l.url }))).slice(0, 5),
      ...data.projects.filter(p => has(`expert ${p.name}`)).slice(0, 3).map(p => ({ key: 'x' + p.id, group: 'Demander', title: `Demander à l’expert de ${p.name}`, icon: Bot, run: then(() => go(`projet/${p.id}/assistant`)) })),
      ...search(data, q).slice(0, 20).map((h: Hit) => ({ key: h.key, group: 'Résultats', title: h.title, sub: [h.type, h.sub].filter(Boolean).join(', '), icon: NAV.find(n => h.page.startsWith(n[0]))?.[2] ?? (h.type === 'Projet' ? LayoutGrid : FileText), run: h.secret ? () => onSecret(h.secret!) : then(() => { const x = h.coll && (data[h.coll] as { id: string; type?: string }[]).find(y => y.id === h.id); if (h.coll === 'notes' && h.projectId) { go(h.page); openNote(h.id!) } else if (x && h.coll !== 'notes') forms.edit((h.coll === 'items' ? x.type : h.coll) as FormColl, x as never); else go(h.page) }) })),
      ...NAV.filter(n => has(n[1])).map(n => ({ key: 'n' + n[0], group: 'Pages', title: n[1], icon: n[2], run: then(() => go(n[0])) })), ...acts.filter(a => has(a.title)),
      { key: 'new', group: 'Créer', title: `Ajouter la tâche « ${quickTask(t, data.projects, today()).title || t} »`, icon: Plus, run: () => { if (add(t)) onClose() } }]
  let last = ''
  return <Modal title="Rechercher" onClose={onClose}><form className="finder" onSubmit={e => { e.preventDefault(); box.current?.querySelector<HTMLElement>('[data-on]')?.click() }}><input type="search" autoFocus aria-label="Rechercher partout" placeholder="Chercher, ouvrir ou créer" value={typed} role="combobox" aria-expanded aria-controls="hits" aria-activedescendant={lines[i] ? 'hit' + i : undefined} onChange={e => { setQ(e.target.value); setI(0) }} onKeyDown={e => { const n = e.key === 'ArrowDown' ? 1 : e.key === 'ArrowUp' ? -1 : 0; if (!n || !lines.length) return; e.preventDefault(); const k = (i + n + lines.length) % lines.length; setI(k); document.getElementById('hit' + k)?.scrollIntoView({ block: 'nearest' }) }} /></form>
    <div className="hits cmd2" id="hits" role="listbox" aria-label="Résultats" ref={box}>{lines.map((l, k) => { const head = l.group !== last, I = l.icon; last = l.group; const kids = <>{I && <I size={18} aria-hidden />}<b>{l.title}</b>{l.sub && <span>{l.sub}</span>}{l.key === 'new' && <QuickHint text={t} />}</>, p = { id: 'hit' + k, role: 'option' as const, 'aria-selected': k === i, 'data-on': k === i || undefined, onPointerMove: () => setI(k) }
      return <Fragment key={l.key}>{head && <h3 role="presentation">{l.group}</h3>}{l.url ? <a {...p} href={l.url} target="_blank" rel="noopener noreferrer" onClick={onClose}>{kids}</a> : <button type="button" {...p} onClick={l.run}>{kids}</button>}</Fragment> })}</div></Modal>
}
function Deadlines({ forms }: { forms: Forms }) { const f = useFilter('Chercher une échéance'); return <><div className="tools gap"><h2>Toutes les échéances</h2>{f.node}</div><List coll="deadlines" forms={forms} filter={f} /></> }
export function App(props: { account?: Account; email?: string; onLogout?(): void; onReset?(): void }) {
  const { team, view, route, go, demo, data, project, pay, setPay, secret, setSecret, online, waiting, creating, setCreating } = useApp(), forms = useForms(), [neu, setNeu] = useState(false), [find, setFind] = useState(false), [menu, setMenu] = useState(false)
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); if (!document.querySelector('dialog[open]')) setFind(true) } if (e.key === 'Escape') setMenu(false) }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [])
  useEffect(() => { const t = setTimeout(() => LATER.reduce((p, f) => p.then(f).then(() => {}, () => {}), Promise.resolve()), 2500); return () => clearTimeout(t) }, [])
  const [shut, setShut] = useState(() => { try { return localStorage.getItem('yvpro-menu') ?? '' } catch { return '' } }), fold2 = (k: string) => setShut(o => { const n = o.includes(k) ? o.replace(k, '') : o + k; try { localStorage.setItem('yvpro-menu', n) } catch { /* choix gardé pour cette visite */ } return n })
  const side = useRef<HTMLElement>(null); useEffect(() => { if (menu) side.current?.querySelector<HTMLElement>('nav a')?.focus() }, [menu])
  // L'entrée ouverte reste visible dans le menu
  useEffect(() => { const f = requestAnimationFrame(() => document.querySelector('.sidebody [aria-current]')?.scrollIntoView({ block: 'nearest' })); return () => cancelAnimationFrame(f) }, [route])
  const unread = data.sync.reduce((n, s) => n + (s.id.startsWith('ml-') ? s.mail?.unread ?? 0 : 0), 0), al = alerts(data, today()), urgent = al.filter(a => a.level === 'urgent').length
  const [page, id, sub] = route.split('/'), nav = (r: string) => { setMenu(false); go(r) }
  useEffect(() => { const n = page === 'projet' ? project(id)?.name : [...NAV, TEAM].find(x => x[0] === page)?.[1]; document.title = n ? `${n}, YAK` : 'YAK' }, [page, id, project])
  const ok = (r: string) => view ? ['dashboard', 'accueil', 'taches', 'calendrier', 'projet'].includes(r) : (!team || CORE.includes(r) || !team.me.modules || team.me.modules.includes(r)) && (team?.me.role !== 'invite' || GUEST.includes(r) || CORE.includes(r)), asks = team?.shares.filter(s => s.ownerId !== team.me.id && s.state === 'attente').length ?? 0
  const link = (r: string, on: boolean, kids: React.ReactNode) => <a key={r} href={hashOf(r)} aria-current={on ? 'page' : undefined} onClick={e => { e.preventDefault(); nav(r) }}>{kids}</a>
  const item = ([r, l, I]: Nav) => link(r, page === r, <><I size={18} aria-hidden />{l}{r === 'mail' && unread > 0 && <span className="badge soft">{unread}<span className="sr"> non lus</span></span>}{r === 'dashboard' && urgent > 0 && <span className="badge">{urgent}<span className="sr"> urgentes</span></span>}{r === 'equipe' && asks > 0 && <span className="badge">{asks}<span className="sr"> à accepter</span></span>}</>)
  return <><div className={page === 'projet' && project(id) ? 'wall on' : 'wall'} aria-hidden style={{ ['--c' as string]: project(id)?.color }}><i /><i /><i /><i /></div><div className="app">
    <aside ref={side} className={menu ? 'glass side open' : 'glass side'} aria-label="Menu">
      <button className="brand" onClick={() => nav('dashboard')}><img src={LOGO} alt="" width="36" height="36" />YAK</button>
      <button className="btn mk" onClick={() => { setMenu(false); setCreating(page === 'projet' ? id : '') }}><Plus size={17} aria-hidden />Créer</button>
      <button className="find" onClick={() => { setMenu(false); setFind(true) }}><Search size={17} aria-hidden />Rechercher<kbd>Ctrl K</kbd></button>
      <div className="sidebody"><nav aria-label="Menu principal">{MAIN.filter(n => ok(n[0])).map(item)}</nav>
      <div className="sect"><h2><button aria-expanded={!shut.includes('p')} onClick={() => fold2('p')}>Projets<ChevronDown size={14} aria-hidden /></button></h2>{team?.me.role !== 'invite' && !view && <button className="icon" aria-label="Nouveau projet" title="Nouveau projet" onClick={() => { setMenu(false); setNeu(true) }}><Plus size={18} /></button>}</div>
      <nav aria-label="Projets" hidden={shut.includes('p')}>{[...data.projects].sort((a, b) => a.name.localeCompare(b.name)).map(p => { const k = al.filter(a => a.projectId === p.id && a.level === 'urgent').length; return link('projet/' + p.id, id === p.id, <><AppIcon p={p} size={22} />{p.name}{p.by && !view && <Users size={14} className="byi" aria-label={`Partagé par ${p.by}`} />}{k > 0 && <span className="cntu" title={`${k} urgent${k > 1 ? 's' : ''}`}>{k}<span className="sr"> urgent{k > 1 ? 's' : ''}</span></span>}</>) })}</nav>
      <div className="sect"><h2><button aria-expanded={!shut.includes('o')} onClick={() => fold2('o')}>Outils<ChevronDown size={14} aria-hidden /></button></h2></div><nav aria-label="Outils" hidden={shut.includes('o')}>{[...MORE, ...(team ? [[TEAM[0], team.me.role === 'superadmin' ? 'Utilisateurs' : 'Partages', TEAM[2]] as Nav] : [])].filter(n => ok(n[0])).map(item)}</nav></div>
      <nav className="sidefoot" aria-label="Réglages">{item(NAV[NAV.length - 1])}</nav>
    </aside>
    <main>{demo && <p className="demo">Démonstration : les fiches des sites sont réelles, les chiffres, clients, produits et messages sont inventés. N’y mets pas de vraies données.</p>}{(!online || waiting > 0) && <p className="offline" role="status"><CloudOff size={17} aria-hidden />{!online ? 'Hors ligne. ' : ''}{waiting > 0 ? `${waiting} changement${waiting > 1 ? 's' : ''} en attente, envoyé${waiting > 1 ? 's' : ''} dès le retour du réseau.` : 'Tes changements partiront au retour du réseau.'}</p>}
      <Suspense fallback={<p className="loading" role="status">Ouverture…</p>}>{!ok(page) && page !== 'projet' ? <><header className="page"><h1>Page non disponible</h1></header><p className="lead">{view ? 'La personne ne verrait pas cette page.' : 'Le superadmin n’a pas ouvert cette page pour ton compte.'}</p></> : page === 'equipe' ? <TeamPage sub={id} /> : page === 'projet' ? <ProjectPage key={id} id={id} page={(sub ?? 'apercu') as Page} forms={forms} /> : page === 'taches' ? <TasksPage forms={forms} /> : page === 'calendrier' || page === 'echeances' ? <><header className="page"><h1>Calendrier</h1><button className="btn" onClick={() => forms.add('deadlines')}><Plus size={17} />Nouvelle échéance</button></header><Calendar forms={forms} /><Deadlines forms={forms} /></>
        : page === 'argent' ? <MoneyPage key={id} start={id} forms={forms} /> : page === 'agents' && data.projects.length ? <AgentsPage sub={id} forms={forms} /> : page === 'mail' ? <><header className="page"><h1>Mail</h1></header><MailPage key={id === 'suivi' ? 's' : 'm'} start={id} /></> : page === 'reseaux' ? <SocialPage forms={forms} /> : page === 'diffusion' ? <DiffusionPage /> : page === 'drive' ? <DrivePage /> : page === 'historique' ? <><header className="page"><h1>Historique</h1></header><History ps={data.projects.filter(p => !p.by)} /></> : page === 'github' ? <GithubPage sub={id} /> : page === 'coffre' ? <VaultPage /> : page === 'contacts' || page === 'emails' ? <><header className="page"><h1>Contacts et mails</h1></header><People forms={forms} /></> : page === 'societes' ? <CompaniesPage forms={forms} /> : page === 'documents' ? <ListPage coll="docs" title="Documents" forms={forms} /> : page === 'devis' ? <PiecesPage /> : page === 'surveillance' ? <Monitor sub={id} /> : page === 'reglages' ? <Settings {...props} sub={id} /> : page === 'accueil' || !data.projects.length ? <Home forms={forms} onNew={() => setNeu(true)} /> : <Dashboard forms={forms} onNew={() => setNeu(true)} />}</Suspense></main>
    <Glass className="dock"><nav aria-label="Raccourcis">{NAV.filter(n => ['dashboard', 'accueil', 'mail'].includes(n[0]) && ok(n[0])).map(([r, l, I]) => link(r, page === r, <><I size={22} aria-hidden />{l}</>))}<button onClick={() => { setMenu(false); setFind(true) }}><Search size={22} aria-hidden />Chercher</button><button onClick={() => { setMenu(false); setCreating(page === 'projet' ? id : '') }}><Plus size={22} aria-hidden />Créer</button><button aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? <X size={22} aria-hidden /> : <Menu size={22} aria-hidden />}Menu</button></nav></Glass>
    <Idle />{forms.node}<Suspense fallback={null}>{creating !== null && <CreateMenu start={creating} onProject={() => setNeu(true)} onClose={() => setCreating(null)} />}{neu && <ProjectForm onClose={() => setNeu(false)} />}{find && <Finder forms={forms} onProject={() => setNeu(true)} onClose={() => setFind(false)} onSecret={id => { setFind(false); setSecret(id) }} />}{secret && <SecretModal id={secret} onClose={() => setSecret('')} />}{pay && <EntityForm coll="money" preset={pay} onClose={() => setPay(null)} />}</Suspense></div></>
}
