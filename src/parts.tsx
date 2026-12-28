import { useState, type ReactNode } from 'react'
import { CalendarArrowDown, Building2, ChevronLeft, ChevronRight, Folder, Globe, PackageSearch, ShoppingBag, Smartphone, type LucideIcon } from 'lucide-react'
import { useApp } from './ctx'
import { eur, Tick, when, type Forms, ProjectSelect, Segment, useDone } from './ui'
import { duePart } from './lib/tasks'
import type { Kind, Project } from './types'
import { safeUrl, addDays, addMonths, calendar, events, history, parse, today, type Event } from './lib/logic'

export const KIND_ICON: Record<Kind, LucideIcon> = { boutique: ShoppingBag, amazon: PackageSearch, app: Smartphone, site: Globe, btp: Building2, autre: Folder }
export function AppIcon({ p, size = 48 }: { p: Project; size?: number }) {
  const { demo } = useApp(), I = KIND_ICON[p.kind ?? 'site'], site = demo ? undefined : safeUrl(p.url)
  // Logo choisi, sinon icône du site lui-même, sinon symbole du type de projet
  const srcs = [p.logo, site && new URL('/apple-touch-icon.png', site).href].filter((x): x is string => !!x), key = srcs.join(), [bad, setBad] = useState<string[]>([]), src = srcs.find(s => !bad.includes(s)), [ok, setOk] = useState('')
  return <span className={ok === src && src ? 'appicon pic' : 'appicon'} key={key} style={{ ['--c' as string]: p.color, width: size, height: size }} aria-hidden>{src && <img src={src} alt="" onLoad={() => setOk(src)} onError={() => setBad(b => [...b, src])} />}<I size={size * .5} strokeWidth={1.9} /></span>
}
/** Logo d'un service connu, demandé au service d'icônes de Google ; symbole de secours sinon */
export function ServiceIcon({ host, icon: I, size = 24 }: { host?: string; icon: LucideIcon; size?: number }) {
  const { demo } = useApp(), [state, setState] = useState<'wait' | 'ok' | 'no'>('wait')
  return <span className="svc" style={{ width: size, height: size }} aria-hidden>{!demo && host && state !== 'no' && <img src={`https://www.google.com/s2/favicons?sz=64&domain=${encodeURIComponent(host)}`} alt="" width={size} height={size} style={state === 'ok' ? undefined : { display: 'none' }} onLoad={() => setState('ok')} onError={() => setState('no')} />}{state !== 'ok' && <I size={size} strokeWidth={1.8} />}</span>
}
export function Card({ title, onOpen, span = 4, children, action }: { title: string; onOpen?(): void; span?: number; children: ReactNode; action?: ReactNode }) {
  return <section className={`card s${span}`}><header>{onOpen ? <h2><button onClick={onOpen}>{title}<ChevronRight size={18} aria-hidden /></button></h2> : <h2>{title}</h2>}{action}</header>{children}</section>
}
export const EV_LABEL = { deadline: 'Échéance', task: 'Tâche', payment: 'Paiement', domain: 'Domaine', chantier: 'Chantier', secret: 'Accès à renouveler', backup: 'Sauvegarde', kbis: 'Kbis', litige: 'Litige', invoice: 'Facture', achat: 'Réception', mail: 'Mail à suivre', post: 'Publication', doc: 'Document', rdv: 'Rendez-vous', materiel: 'Matériel' }
export function useOpenEvent(forms: Forms) {
  const { data, go } = useApp()
  return (e: Event) => {
    if (e.kind === 'mail') return go('mail/suivi')
    if (e.kind === 'domain') return go('projet/' + e.id)
    if (e.kind === 'litige') return go(`projet/${e.projectId}/ventes`)
    if (e.kind === 'invoice') { const m = data.money.find(x => x.id === e.id); if (m) forms.edit('money', m); return }
    if (e.kind === 'doc') { const x = data.docs.find(x => x.id === e.id); if (x) forms.edit('docs', x); return }
    if (e.kind === 'kbis') { const c = data.companies.find(x => x.id === e.id); if (c) forms.edit('companies', c); return }
    if (e.kind === 'secret') return go(e.projectId ? `projet/${e.projectId}/acces` : 'coffre')
    if (e.kind === 'chantier' || e.kind === 'achat' || e.kind === 'backup' || e.kind === 'post' || e.kind === 'rdv' || e.kind === 'materiel') { const i = data.items.find(x => x.id === e.id); if (i) forms.edit(i.type, i); return }
    const coll = e.kind === 'deadline' ? 'deadlines' : e.kind === 'task' ? 'tasks' : 'money'
    const item = (data[coll] as { id: string }[]).find(x => x.id === e.id)
    if (item) forms.edit(coll, item)
  }
}
const monthName = (m: string, o: Intl.DateTimeFormatOptions = { month: 'long', year: 'numeric' }) => parse(m + '-01').toLocaleDateString('fr-FR', o)
export function MonthNav({ month, set }: { month: string; set(m: string): void }) {
  const go = (n: number) => set(addMonths(month + '-01', n).slice(0, 7))
  return <div className="monthnav"><button className="icon" aria-label="Mois précédent" onClick={() => go(-1)}><ChevronLeft size={20} /></button><b aria-live="polite">{monthName(month)}</b><button className="icon" aria-label="Mois suivant" onClick={() => go(1)}><ChevronRight size={20} /></button>{month !== today().slice(0, 7) && <button className="link" onClick={() => set(today().slice(0, 7))}>Aujourd’hui</button>}</div>
}

const KINDS_CAL: Record<string, [string, Event['kind'][]]> = { tout: ['Tout', []], faire: ['À faire', ['task', 'deadline', 'mail', 'kbis', 'secret', 'backup', 'domain', 'doc', 'litige', 'rdv', 'materiel']], argent: ['Argent', ['payment', 'invoice']], metier: ['Métier', ['chantier', 'achat', 'post']] }
/** Calendrier : on glisse un élément pour changer sa date, on coche depuis le jour choisi */
export function Calendar({ forms, projectId }: { forms: Forms; projectId?: string }) {
  const { data, project, patch, demo, toast } = useApp(), done = useDone(), now = today(), [month, setMonth] = useState(now.slice(0, 7)), [sel, setSel] = useState(now), [pid, setPid] = useState(''), [kind, setKind] = useState('tout'), [over, setOver] = useState(''), open = useOpenEvent(forms)
  const days = calendar(month), only = projectId ?? pid, want = KINDS_CAL[kind][1]
  const ev = events(data, days[0], days[days.length - 1]).filter(e => (!only || e.projectId === only) && (!want.length || want.includes(e.kind))), on = (d: string) => ev.filter(e => e.date === d)
  const chosen = sel >= days[0] && sel <= days[days.length - 1] ? sel : month + '-01', wide = (d: string) => parse(d).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }).replace(/^./, c => c.toUpperCase())
  const can = (e: Event) => !e.later && ['task', 'deadline', 'post', 'rdv', 'achat', 'chantier', 'invoice', 'mail'].includes(e.kind)
  const move = (e: Event, d: string) => { if (d === e.date) return; const say = `Déplacé au ${parse(d).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}`, t = e.kind === 'task' && data.tasks.find(x => x.id === e.id)
    if (t) patch('tasks', t.id, duePart(t, d), say); else if (e.kind === 'deadline') patch('deadlines', e.id, { date: d, anchor: d }, say); else if (e.kind === 'post' || e.kind === 'rdv') patch('items', e.id, { start: d }, say); else if (e.kind === 'invoice') patch('money', e.id, { due: d }, say); else if (e.kind === 'mail') patch('follows', e.id, { due: d }, say); else patch('items', e.id, { end: d }, say) }
  // Un fichier à ouvrir dans l'agenda du téléphone : 6 mois, sans les paiements
  const exporter = async () => { if (demo) return toast('L’export marche dans ta version installée'); const { toIcs } = await import('./lib/ics'), l = events(data, now, addDays(now, 183)).filter(e => (!only || e.projectId === only) && e.kind !== 'payment'); if (!l.length) return toast('Rien à exporter dans les 6 prochains mois'); const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([toIcs(l, id => project(id)?.name)], { type: 'text/calendar' })); a.download = 'yak-agenda.ics'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }
  return <><div className="tools calbar"><Segment label="Type d’élément" value={kind} onChange={setKind} options={Object.fromEntries(Object.entries(KINDS_CAL).map(([k, v]) => [k, v[0]]))} /><span className="btns">{!projectId && <ProjectSelect value={pid} onChange={setPid} none="Tous les projets" />}<button className="btn ghost" title="Pour Google Agenda, Apple Calendrier ou Outlook" onClick={exporter}><CalendarArrowDown size={16} />Vers mon agenda</button><button className="btn ghost" onClick={() => { setMonth(now.slice(0, 7)); setSel(now) }}>Aujourd’hui</button></span></div>
  <div className="calwrap"><section className="card cal"><MonthNav month={month} set={setMonth} />
    <div className="week" aria-hidden>{['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'].map(d => <span key={d}>{d}</span>)}</div>
    <div className="days">{days.map(d => { const l = on(d); return <button key={d} className={`day${d.slice(0, 7) !== month ? ' out' : ''}${d === now ? ' now' : ''}${over === d ? ' over' : ''}`} aria-pressed={d === chosen} aria-label={`${wide(d)}, ${l.length} élément${l.length > 1 ? 's' : ''}`} onClick={() => setSel(d)} onDragOver={e => { e.preventDefault(); setOver(d) }} onDragLeave={() => setOver('')} onDrop={e => { e.preventDefault(); setOver(''); const x = ev.find(y => y.key === e.dataTransfer.getData('text/plain')); if (x && can(x)) move(x, d) }}>
      <b>{+d.slice(8)}</b>{l.slice(0, 3).map(e => <span key={e.key} draggable={can(e)} onDragStart={x => { x.dataTransfer.setData('text/plain', e.key); x.dataTransfer.effectAllowed = 'move' }} title={e.title} className={d < now && e.kind !== 'payment' ? 'ev late' : 'ev'} style={{ ['--c' as string]: project(e.projectId)?.color ?? '#7B7F89' }}>{e.title}</span>)}{l.length > 3 && <small>+ {l.length - 3}</small>}</button> })}</div></section>
    <section className="card dayside"><h2>{wide(chosen)}</h2>
      {on(chosen).length ? <ul className="mini">{on(chosen).map(e => { const t = !e.later && e.kind === 'task' && data.tasks.find(x => x.id === e.id), dl = !e.later && e.kind === 'deadline' && data.deadlines.find(x => x.id === e.id); return <li key={e.key}>{t || dl ? <Tick label={'Terminer ' + e.title} onClick={() => t ? done.task(t) : dl && done.deadline(dl)} /> : <i className="dot" style={{ background: project(e.projectId)?.color ?? '#7B7F89' }} />}<button className="grow" onClick={() => open(e)}>{e.title}<small>{EV_LABEL[e.kind]}{e.amount ? `, ${eur(e.amount)}` : ''}{!projectId && project(e.projectId) ? `, ${project(e.projectId)!.name}` : ''}{e.later && ', répétition'}</small></button></li> })}</ul> : <p className="quiet">Rien de prévu ce jour.</p>}
      <div className="stack"><button className="btn ghost" onClick={() => forms.add('tasks', { due: chosen, projectId: only || undefined })}>Ajouter une tâche</button><button className="btn ghost" onClick={() => forms.add('rdv', { start: chosen, projectId: only || undefined })}>Ajouter un rendez-vous</button><button className="btn ghost" onClick={() => forms.add('deadlines', { date: chosen, projectId: only || undefined })}>Ajouter une échéance</button></div>
    </section></div></>
}

const nice = (n: number) => { const p = 10 ** Math.floor(Math.log10(n)); return [1, 2, 2.5, 5, 10].map(x => x * p).find(x => x >= n)! }
/** Revenus et dépenses par mois, valeurs au survol ou au clavier, tableau disponible dessous */
export function MoneyChart({ projectId, months = 12, table }: { projectId?: string; months?: number; table?: boolean }) {
  const { data, own } = useApp(), h = history((projectId ? data : own).money, today(), months, projectId), [at, setAt] = useState<number | null>(null)
  const top = nice(Math.max(10000, ...h.flatMap(x => [x.income, x.expense]))), y = (v: number) => `${v / top * 100}%`
  if (!h.some(x => x.income || x.expense)) return <p className="quiet">Le graphique s’affichera dès ton premier revenu ou ta première dépense.</p>
  const f = at === null ? null : h[at]
  return <div className="chart"><div className="key"><span><i className="in" />Revenus</span><span><i className="out" />Dépenses</span></div>
    <div className="plot" onPointerLeave={() => setAt(null)}>{[1, .5, 0].map(t => <span key={t} className="grid" style={{ bottom: `${t * 100}%` }}><em>{eur(top * t)}</em></span>)}
      <div className="cols12">{h.map((x, i) => <button key={x.month} aria-label={`${monthName(x.month)} : ${eur(x.income)} de revenus, ${eur(x.expense)} de dépenses`} className={at === i ? 'on' : ''} onPointerEnter={() => setAt(i)} onFocus={() => setAt(i)} onBlur={() => setAt(null)} onClick={() => setAt(i)}><i className="in" style={{ height: y(x.income) }} /><i className="out" style={{ height: y(x.expense) }} /></button>)}</div>
      {f && <div className="tip" style={{ left: `clamp(80px, ${(at! + .5) / months * 100}%, calc(100% - 80px))` }}><b>{monthName(f.month)}</b><span><i className="in" />{eur(f.income)}</span><span><i className="out" />{eur(f.expense)}</span><span>Résultat {eur(f.net)}</span></div>}</div>
    <div className="xs" aria-hidden>{h.map((x, i) => <span key={x.month} className={(h.length - 1 - i) % 2 ? 'odd' : ''}>{monthName(x.month, { month: 'short' })}</span>)}</div>
    {table && <details><summary>Voir les chiffres en tableau</summary><table><thead><tr><th>Mois</th><th>Revenus</th><th>Dépenses</th><th>Résultat</th></tr></thead><tbody>{[...h].reverse().map(x => <tr key={x.month}><th>{monthName(x.month)}</th><td>{eur(x.income)}</td><td>{eur(x.expense)}</td><td>{eur(x.net)}</td></tr>)}</tbody></table></details>}</div>
}

type Column = { key: string; label: string }
/** Colonnes avec glisser-déposer ; le menu de chaque carte fait la même chose au clavier et au doigt */
export function Board<T extends { id: string }>({ columns, rows, colOf, onMove, card, onOpen, nameOf, add, addIn, tick }: { columns: Column[]; rows: T[]; colOf(r: T): string; onMove(r: T, col: string): void; card(r: T): ReactNode; onOpen(r: T): void; nameOf(r: T): string; tick?(r: T): void; add?(col: string): void; /** colonnes avec un bouton Ajouter, toutes par défaut */ addIn?: string[] }) {
  const [over, setOver] = useState('')
  return <div className="kanban" style={{ ['--n' as string]: columns.length }}>{columns.map(c => { const l = rows.filter(r => colOf(r) === c.key); return <section key={c.key} className={over === c.key ? 'column over' : 'column'} aria-label={c.label}
    onDragOver={e => { e.preventDefault(); setOver(c.key) }} onDragLeave={e => { if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver('') }} onDrop={e => { e.preventDefault(); setOver(''); const r = rows.find(x => x.id === e.dataTransfer.getData('text/plain')); if (r && colOf(r) !== c.key) onMove(r, c.key) }}>
    <h3>{c.label}<span>{l.length}</span></h3>
    {l.map(r => <article key={r.id} draggable onDragStart={e => { e.dataTransfer.setData('text/plain', r.id); e.dataTransfer.effectAllowed = 'move' }}><div className="cardtop">{tick && <Tick on={(r as { done?: boolean }).done} label={'Terminer ' + nameOf(r)} onClick={() => tick(r)} />}<button className="open" onClick={() => onOpen(r)}>{nameOf(r)}</button></div>{card(r)}<select className="mover" aria-label={'Déplacer ' + nameOf(r)} value={c.key} onChange={e => onMove(r, e.target.value)}>{columns.map(x => <option key={x.key} value={x.key}>{x.label}</option>)}</select></article>)}
    {!l.length && <p className="drop">Glisse une carte ici</p>}{add && (!addIn || addIn.includes(c.key)) && <button className="link addcol" onClick={() => add(c.key)}>Ajouter</button>}</section> })}</div>
}
export const soon = (e: Event) => <time className={e.date < today() ? 'err' : ''}>{when(e.date)}</time>
export { addDays }
