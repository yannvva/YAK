import { Suspense, useState } from 'react'
import { later } from '../later'
import { Camera, Landmark, Download, ExternalLink, FileText, Mail, Paperclip, Phone, Plus } from 'lucide-react'
import { useApp } from '../ctx'
import { day, Empty, eur, FORMS, Segment, Tag, Tick, useDone, useFilter, when, type Filter, type FormColl, type Forms, useMore } from '../ui'
import { REPEAT, type Mailbox } from '../types'
import { Card, MoneyChart, MonthNav, ProjIcon } from '../parts'
import { Bills } from './Invoices'
import { openBills, lateDays, sumOf } from '../lib/invoice'
import { monthCsv } from '../lib/export'
import { monthlyCost, monthRange, occurrences, safeUrl, today, totals } from '../lib/logic'
import { Select } from '../select'
import { TimeCard } from './Temps'

const CashCard = later(() => import('./Cash'), 'CashCard')
const Receipts = later(() => import('./Receipts'), 'Receipts'), BankModal = later(() => import('./Bank'), 'BankModal')
const StripeBand = later(() => import('./StripeBand'), 'StripeBand')
type P = { forms: Forms; projectId?: string }
const EMPTY: Partial<Record<FormColl, string>> = {
  deadlines: 'Ajoute les dates à ne pas rater : domaines, assurances, déclarations.', money: 'Ajoute un revenu, une dépense ou un abonnement.',
  docs: 'Range ici les liens vers tes contrats, Kbis et logos.', contacts: 'Ajoute tes clients, fournisseurs et partenaires.', mailboxes: 'Ajoute les adresses e-mail de tes projets pour les ouvrir d’ici.',
}
export const mailUrl = (m: Mailbox) => safeUrl(m.webmail) ?? (/@(gmail|googlemail)\./i.test(m.address) ? `https://mail.google.com/mail/?authuser=${encodeURIComponent(m.address)}` : /@(outlook|hotmail|live|msn)\./i.test(m.address) ? 'https://outlook.live.com/mail/' : undefined)

export function List({ coll, forms, projectId, plain, filter, cat }: P & { coll: FormColl; plain?: boolean; filter?: Filter; /** dossier de documents affiché */ cat?: string }) {
  const { data } = useApp(), done = useDone(), now = today()
  const mine = <T extends { projectId?: string }>(r: T[]) => r.filter(x => (!projectId || x.projectId === projectId) && (!filter || filter.test(x.projectId, ...['title', 'label', 'name', 'address', 'category', 'role', 'email', 'phone', 'usage', 'note', 'who', 'ref'].map(k => (x as Record<string, any>)[k]))))
  const tag = (id?: string) => !projectId && <Tag id={id} />
  const [old, setOld] = useState(false), [max, setMax] = useState(60); let all = 0; const cut = <T,>(l: T[]) => { all = l.length; return l.slice(0, max) } // les longues listes s'affichent par morceaux
  let rows: React.ReactNode[] = [], hidden = 0
  if (coll === 'deadlines') {
    const a = mine(data.deadlines); hidden = a.filter(t => t.done).length
    rows = cut(a.filter(t => old || !t.done).sort((x, y) => +x.done - +y.done || x.date.localeCompare(y.date)))
      .map(d => <li key={d.id} className={d.done ? 'done' : ''}><Tick on={d.done} label={'Terminer ' + d.title} onClick={() => done.deadline(d)} /><span className="main">{d.title}<small>{d.category}{d.repeat !== 'none' && `, ${REPEAT[d.repeat].toLowerCase()}`}</small></span>{tag(d.projectId)}<time className={!d.done && d.date < now ? 'err' : ''}>{d.done ? day(d.date) : when(d.date)}</time>{forms.actions(coll, d)}</li>)
  } else if (coll === 'money') {
    rows = cut(mine(data.money).filter(m => !m.open).sort((x, y) => y.date.localeCompare(x.date)))
      .map(m => <li key={m.id} className={m.end && m.end < now ? 'done' : ''}><span className="main">{m.label}<small>{m.repeat === 'none' ? day(m.date) : m.end ? `${REPEAT[m.repeat]}, arrêté le ${day(m.end)}` : `${REPEAT[m.repeat]} depuis le ${day(m.date)}`}</small></span>{tag(m.projectId)}<b className={m.kind === 'income' ? 'amt in' : 'amt'}>{m.kind === 'income' ? '+' : '−'} {eur(m.amount)}</b>{forms.actions(coll, m)}</li>)
  } else if (coll === 'docs') {
    rows = cut(mine(data.docs).filter(x => !cat || x.category === cat).sort((x, y) => x.title.localeCompare(y.title))).map(d => <li key={d.id}><span className="sicon"><FileText size={19} aria-hidden /></span><span className="main"><a href={safeUrl(d.url)} target="_blank" rel="noopener noreferrer">{d.title}</a><small>{d.category}</small></span>{d.expires && <time className={d.expires < now ? 'err' : ''}>{d.expires < now ? `expiré, ${when(d.expires)}` : `valable jusqu’au ${day(d.expires)}`}</time>}{tag(d.projectId)}{forms.actions(coll, d)}</li>)
  } else if (coll === 'contacts') {
    rows = cut(mine(data.contacts).sort((x, y) => x.name.localeCompare(y.name))).map(c => <li key={c.id}><span className="avatar" aria-hidden>{c.name[0]?.toUpperCase()}</span><span className="main">{c.name}{c.role && <small>{c.role}</small>}</span>{tag(c.projectId)}<span className="reach">{c.email && <a href={'mailto:' + encodeURIComponent(c.email).replace('%40', '@')}><Mail size={15} aria-hidden />{c.email}</a>}{c.phone && <a href={'tel:' + c.phone.replace(/[^+\d]/g, '')}><Phone size={15} aria-hidden />{c.phone}</a>}</span>{forms.actions(coll, c)}</li>)
  } else {
    rows = cut(mine(data.mailboxes).sort((x, y) => x.address.localeCompare(y.address))).map(m => { const u = mailUrl(m); return <li key={m.id}><span className="sicon"><Mail size={19} aria-hidden /></span><span className="main">{m.address}{m.usage && <small>{m.usage}</small>}</span>{tag(m.projectId)}{u ? <a className="btn ghost sm" href={u} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} aria-hidden />Ouvrir la boîte</a> : <button className="btn ghost sm" onClick={() => forms.edit(coll, m)}>Ajouter le lien</button>}{forms.actions(coll, m)}</li> })
  }
  return <>{rows.length ? <><ul className="rows">{rows}</ul>{all > max && <button className="btn ghost more" onClick={() => setMax(max + 200)}>Voir la suite ({all - max})</button>}</> : filter?.on ? <Empty action={<button className="btn ghost" onClick={filter.clear}>Effacer le filtre</button>}>Rien ne correspond à ce filtre.</Empty> : <Empty>{EMPTY[coll]}</Empty>}
    <div className="under">{projectId && !plain && <button className="btn ghost add" onClick={() => forms.add(coll, { projectId })}><Plus size={16} />{FORMS[coll].add}</button>}
      {hidden > 0 && <button className="textbtn" onClick={() => setOld(!old)}>{old ? 'Masquer' : 'Afficher'} {hidden} terminée{hidden > 1 ? 's' : ''}</button>}</div></>
}
export function ListPage({ coll, title, forms }: P & { coll: FormColl; title: string }) {
  const { data } = useApp(), f = useFilter('Chercher'), [cat, setCat] = useState(''), cats = coll === 'docs' ? [...new Set(data.docs.map(d => d.category))].sort() : []
  return <><header className="page"><h1>{title}</h1><button className="btn" onClick={() => forms.add(coll, cat ? { category: cat } : undefined)}><Plus size={16} />{FORMS[coll].add}</button></header><div className="tools">{cats.length > 1 && <Segment label="Dossier" value={cat} onChange={setCat} options={{ '': `Tous ${data.docs.length}`, ...Object.fromEntries(cats.map(c => [c, `${c} ${data.docs.filter(d => d.category === c).length}`])) }} />}{f.node}</div><List coll={coll} forms={forms} filter={f} cat={cat} /></>
}

export function MoneyPage({ forms, projectId, start }: P & { start?: string }) {
  const { data: all, own, go, project } = useApp(), data = projectId ? all : { ...all, money: own.money, projects: own.projects }, now = today(), [month, setMonth] = useState(now.slice(0, 7)), [view, setView] = useState(start === 'factures' || projectId && openBills(data, undefined, projectId).length ? 'factures' : start === 'tout' ? 'tout' : 'mois'), [bare, setBare] = useState(false), [bank, setBank] = useState(start === 'releve'), [shot, setShot] = useState(start === 'ticket'), f = useFilter('Chercher un mouvement'), wait = openBills(data, 'income', projectId), late = wait.filter(m => lateDays(m, now) > 0)
  const mine = data.money.filter(m => !projectId || m.projectId === projectId)
  const [from, to] = monthRange(month), t = totals(mine, from, to), goal = projectId ? project(projectId)?.goal : undefined
  const lines = [...data.projects.map(p => ({ id: p.id, name: p.name, color: p.color, ...totals(data.money, from, to, p.id) })), { id: '', name: 'Sans projet', color: '#7B7F89', ...totals(data.money.map(m => project(m.projectId) ? m : { ...m, projectId: undefined }), from, to, '') }]
    .filter(l => l.income || l.expense).sort((a, b) => b.net - a.net)
  const moves = mine.filter(m => !m.open && f.test(m.projectId, m.label, m.who, m.ref)).flatMap(m => occurrences(m, from, to).map(d => ({ m, d }))).sort((a, b) => b.d.localeCompare(a.d))
  const noDoc = moves.filter(x => x.m.kind === 'expense' && x.m.repeat === 'none' && !x.m.doc).length
  const byCat = new Map<string, number>(); for (const m of mine) if (m.kind === 'expense' && !m.open) { const n = occurrences(m, from, to).length; if (n) byCat.set(m.cat ?? 'Sans poste', (byCat.get(m.cat ?? 'Sans poste') ?? 0) + n * m.amount) }
  const cats = [...byCat].sort((a, b) => b[1] - a[1]).slice(0, 8); if (cats.length === 1 && cats[0][0] === 'Sans poste') cats.length = 0
  const [shown, more] = useMore(moves.filter(x => !bare || !noDoc || x.m.kind === 'expense' && x.m.repeat === 'none' && !x.m.doc), 60, month + bare)
  const add = <><button className="btn ghost" onClick={() => setShot(true)}><Camera size={17} aria-hidden />Ticket ou facture</button>{shot && <Suspense fallback={null}><Receipts projectId={projectId} onClose={() => { setShot(false); if (start === 'ticket') go('argent') }} /></Suspense>}<button className="btn ghost" onClick={() => setBank(true)}><Landmark size={17} aria-hidden />Relevé bancaire</button>{bank && <Suspense fallback={null}><BankModal projectId={projectId} onClose={() => { setBank(false); if (start === 'releve') go('argent') }} /></Suspense>}<button className="btn" onClick={() => forms.add('money', { projectId })}><Plus size={17} />Nouveau mouvement</button></>
  // Venu pour ses factures : la liste d'abord, sans les graphiques
  const focus = !projectId && start === 'factures' && view === 'factures'
  return <>{projectId ? <div className="tools"><MonthNav month={month} set={setMonth} />{add}</div> : <header className="page"><h1>Argent</h1><div className="btns"><MonthNav month={month} set={setMonth} />{add}</div></header>}
    <div className="grid12"><section className="card s12 figures"><div><span>Revenus</span><b>{eur(t.income)}</b>{goal ? <small>{Math.round(t.income / goal * 100)} % de l’objectif de {eur(goal)}</small> : null}</div><div><span>Dépenses</span><b>{eur(t.expense)}</b></div><div><span>Résultat</span><b className={t.net < 0 ? 'err' : ''}>{eur(t.net)}</b></div><div><span>À encaisser</span><b>{eur(sumOf(wait))}</b>{late.length > 0 ? <small className="err">{eur(sumOf(late))} en retard</small> : <small>{wait.length ? `${wait.length} facture${wait.length > 1 ? 's' : ''}` : 'Rien en attente'}</small>}</div><div><span>Abonnements</span><b>{eur(Math.round(monthlyCost(mine, now)))}</b><small>par mois en moyenne</small></div></section></div>
    {!focus && <><div className="grid12">
      <Card title="Les 12 derniers mois" span={projectId ? 12 : 7}><MoneyChart projectId={projectId} table /></Card>
      {!projectId && <Card title="Par projet" span={5}>{lines.length ? <ul className="mini">{lines.map(l => <li key={l.id}><ProjIcon id={l.id} />{l.id ? <button className="grow" onClick={() => go(`projet/${l.id}/argent`)}>{l.name}<small>{eur(l.income)} reçus, {eur(l.expense)} dépensés</small></button> : <span className="grow">{l.name}<small>{eur(l.income)} reçus, {eur(l.expense)} dépensés</small></span>}<b className={l.net < 0 ? 'err' : ''}>{eur(l.net)}</b></li>)}</ul> : <p className="quiet">Aucun mouvement ce mois-ci.</p>}</Card>}</div>
    <Suspense fallback={null}>{!projectId && <CashCard />}<StripeBand projectId={projectId} /></Suspense>
    <div className="grid12 timec"><Suspense fallback={null}><TimeCard projectId={projectId} /></Suspense></div>
    {cats.length > 0 && <section className="card gapb"><header><h2>Où part l’argent</h2><span className="quiet">dépenses du mois</span></header><ul className="cats">{cats.map(([c, v]) => <li key={c}><span>{c}</span><i aria-hidden><b style={{ width: `${v / cats[0][1] * 100}%` }} /></i><strong>{eur(v)}</strong></li>)}</ul></section>}</>}
    {(mine.length > 0 || moves.length > 0) && <div className="tools"><Segment label="Mouvements affichés" value={view} onChange={setView} options={{ mois: 'Mouvements du mois', factures: 'Factures en attente', tout: 'Tout et abonnements' }} />{!projectId && f.node}{view === 'mois' && noDoc > 0 && <button className="chip sm" aria-pressed={bare} onClick={() => setBare(!bare)}>{noDoc} dépense{noDoc > 1 ? 's' : ''} sans facture jointe</button>}</div>}
    {view === 'factures' ? <Bills forms={forms} projectId={projectId} filter={f} /> : view === 'tout' ? <List coll="money" forms={forms} projectId={projectId} plain filter={f} /> : moves.length ? <ul className="rows">{shown.map(({ m, d }) => <li key={m.id + d}><time>{day(d)}</time><button className="main link2" onClick={() => forms.edit('money', m)}>{m.label}{(m.who || m.ref) && <small>{[m.who, m.ref].filter(Boolean).join(', ')}</small>}</button>{safeUrl(m.doc) && <a className="icon" aria-label={'Facture : ' + m.label} href={safeUrl(m.doc)} target="_blank" rel="noopener noreferrer"><Paperclip size={17} /></a>}{!projectId && <Tag id={m.projectId} />}<b className="amt">{m.kind === 'income' ? '+' : '−'} {eur(m.amount)}</b></li>)}{more && <li className="morerow">{more}</li>}</ul> : <Empty>{f.on ? 'Rien ne correspond à ce filtre.' : mine.length ? 'Aucun mouvement sur ce mois.' : 'Ajoute ton premier revenu ou ta première dépense avec « Nouveau mouvement ». Un fichier Excel ou CSV s’importe dans la même fenêtre.'}</Empty>}
    {!projectId && <ExportMonth month={month} />}
  </>
}

function ExportMonth({ month }: { month: string }) {
  const { own: data, demo, toast } = useApp(), [co, setCo] = useState(''), [year, setYear] = useState(false), span = year ? month.slice(0, 4) : month, { count, csv, vatIn, vatOut } = monthCsv(data, span, co || undefined)
  function go() {
    if (demo) return toast('Le téléchargement marche dans ta version installée')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' })); a.download = `mouvements-${span}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  return <section className="card export"><div><h2>Pour ton comptable</h2><p className="quiet">{count} mouvement{count > 1 ? 's' : ''} {year ? ` de ${span}` : ' du mois'} avec société, projet, client, TVA, numéro et lien de facture. S’ouvre dans Excel.</p>{(vatIn > 0 || vatOut > 0) && <p className="quiet">TVA notée : {eur(vatIn)} sur les revenus, {eur(vatOut)} sur les dépenses, soit {eur(Math.abs(vatIn - vatOut))} {vatIn >= vatOut ? 'à reverser' : 'en ta faveur'}. À vérifier avec ton comptable.</p>}</div><div className="btns"><Segment label="Période à exporter" value={year ? 'an' : 'mois'} onChange={v => setYear(v === 'an')} options={{ mois: 'Mois', an: 'Année' }} /><Select aria-label="Société à exporter" value={co} onChange={e => setCo(e.target.value)}><option value="">Toutes les sociétés</option>{data.companies.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select><button className="btn" disabled={!count} onClick={go}><Download size={17} />Exporter</button></div></section>
}
