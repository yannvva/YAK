import { ArrowUpRight } from 'lucide-react'
import { useApp } from '../ctx'
import { AppIcon } from '../parts'
import { eur, type Forms } from '../ui'
import { alerts, completeness, type Alert } from '../lib/alerts'
import { amazonTotals } from '../lib/amazon'
import { lateDays, openBills, sumOf } from '../lib/invoice'
import { cash } from '../lib/stripe'
import { ago, events, addDays, monthRange, safeUrl, totals, type Event } from '../lib/logic'
import type { Data, Project } from '../types'
import { ghOf, salesOf } from '../bits'

const runBad = (r: string | null) => r === 'failure' || r === 'timed_out' || r === 'startup_failure'
type Fact = { l: string; v: string; s?: string; bad?: boolean; to: string }
export type Info = { p: Project; mine: Alert[]; urgent: Alert[]; facts: Fact[]; site: [string, string] | null; net: number; last: string; next?: Event }
/** État d'un projet : ses alertes, ses chiffres utiles selon ce qu'il contient vraiment, son site */
export function infoOf(p: Project, d: Data, now: string, al = alerts(d, now), all = events(d, now, addDays(now, 84))): Info {
  const [from] = monthRange(now.slice(0, 7)), mine = al.filter(a => a.projectId === p.id), urgent = mine.filter(a => a.level === 'urgent'), t = totals(d.money, from, now, p.id), gh = ghOf(d.sync, p)?.github, check = d.checks.find(c => c.id === p.id && safeUrl(c.url) === safeUrl(p.url)), tasks = d.tasks.filter(x => x.projectId === p.id && !x.done), late = tasks.filter(x => x.due && x.due < now).length, sales = salesOf(d.sync, p)?.sales, offers = d.items.filter(i => i.type === 'offre' && i.projectId === p.id), bills = openBills(d, 'income').filter(m => m.projectId === p.id), pct = completeness(p, d), sick = check?.pages?.filter(x => !x.ok).length ?? 0
  const facts: Fact[] = [{ l: 'Tâches', v: String(tasks.length), s: late ? `${late} en retard` : tasks.length ? 'à jour' : 'aucune', bad: late > 0, to: 'taches' }]
  if (offers.length) { const a = amazonTotals(offers); facts.push({ l: 'Amazon, 30 j', v: eur(Math.round(a.sales / 100) * 100), s: `${eur(Math.round(a.profit / 100) * 100)} net`, bad: a.profit < 0, to: 'amazon' }) }
  if (sales) facts.push({ l: 'Ventes, 30 j', v: cash(sales.d30, sales.currency), s: sales.live ? `${sales.n30} paiement${sales.n30 > 1 ? 's' : ''}` : 'mode test', to: 'ventes' })
  if (bills.length) { const x = bills.filter(m => lateDays(m, now) > 0); facts.push({ l: 'À encaisser', v: eur(sumOf(bills)), s: x.length ? `${eur(sumOf(x))} en retard` : `${bills.length} facture${bills.length > 1 ? 's' : ''}`, bad: x.length > 0, to: 'argent' }) }
  if (gh) facts.push({ l: 'Dernier push', v: ago(gh.pushedAt).replace('il y a ', ''), s: !gh.run ? undefined : gh.run.status !== 'completed' ? 'tests en cours' : runBad(gh.run.result) ? 'tests en échec' : gh.run.result === 'success' ? 'tests réussis' : undefined, bad: gh.run?.status === 'completed' && runBad(gh.run.result), to: 'code' })
  const fans = d.items.filter(i => i.type === 'reseau' && i.projectId === p.id && i.fans !== undefined); if (fans.length) facts.push({ l: 'Abonnés', v: fans.reduce((n, i) => n + i.fans!, 0).toLocaleString('fr-FR'), s: `${fans.length} compte${fans.length > 1 ? 's' : ''}`, to: 'reseaux' })
  if (t.income || t.expense) facts.push({ l: 'Ce mois-ci', v: eur(t.net), s: t.net < 0 ? 'perte' : 'résultat', bad: t.net < 0, to: 'argent' })
  if (check?.ok && check.ms) facts.push({ l: 'Réponse', v: `${check.ms} ms`, s: check.ms > 1500 ? 'lent' : 'rapide', to: 'site' })
  if (p.by) facts.push({ l: 'Partagé par', v: p.by, s: 'dossier reçu', to: '' }); else facts.push({ l: 'Dossier', v: `${pct} %`, s: 'rempli', to: '' })
  return { p, mine, urgent, facts, site: !p.url ? null : !check ? ['', 'Pas testé'] : !check.ok ? ['bad', 'En panne'] : sick ? ['warn0', `${sick} page${sick > 1 ? 's' : ''} à vérifier`] : ['good', 'En ligne'], net: t.net, last: gh?.pushedAt ?? '', next: all.find(e => e.projectId === p.id) }
}
/** Une ligne par projet : l'essentiel, sans case vide */
export function ProjectRows({ l }: { l: Info[]; forms?: Forms }) {
  const { go } = useApp()
  return <ul className="prows">{l.map(({ p, urgent, mine, facts, site }) => { const soon = mine.filter(a => a.level === 'soon').length, a = urgent[0] ?? mine.find(x => x.level === 'soon'); return <li key={p.id} className="card" style={{ ['--c' as string]: p.color }}><button className="phead" onClick={() => go('projet/' + p.id)}><AppIcon p={p} size={40} /><span className="grow"><b>{p.name}</b><small>{urgent.length ? <span className="err">{urgent.length} urgence{urgent.length > 1 ? 's' : ''}</span> : 'Rien d’urgent'}{soon > 0 && `, ${soon} bientôt`}</small></span></button>
    <span className="pone">{a ? a.text : 'Tout est à jour'}</span><span className="pfacts">{facts.slice(1, 4).map(f => <button key={f.l} onClick={() => go(`projet/${p.id}${f.to && '/' + f.to}`)}><span>{f.l}</span><b>{f.v}</b><small className={f.bad ? 'err' : ''}>{f.s}</small></button>)}</span>
    {site ? <button className={'state0 ' + site[0]} onClick={() => go(`projet/${p.id}/site`)}><i aria-hidden />{site[1]}</button> : <span />}<button className="icon" aria-label={'Ouvrir ' + p.name} onClick={() => go('projet/' + p.id)}><ArrowUpRight size={18} /></button></li> })}</ul>
}
