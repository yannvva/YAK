import { findings } from './suivi.ts'
import { auditOf } from './monitor.ts'
import { behind } from './social.ts'
import { NETS, type Data, type Item, type Page, type Project } from '../types.ts'
import { addDays, addMonths, ago, daysBetween, checklist, events, hostOf, missing, safeUrl } from './logic.ts'
import { parseRepo } from './github.ts'
import { supabaseRef } from './services.ts'
import { cash } from './stripe.ts'
import { flags } from './amazon.ts'
import { waiting } from './invoice.ts'

/** Stock bas : à zéro, ou sous le seuil choisi */
export const isLow = (i: Item) => i.type === 'produit' && i.state === 'vente' && i.stock !== undefined && (i.stock === 0 || i.low !== undefined && i.stock <= i.low)
/** Date de retour d'une alerte reportée : 7 jours, mais toujours avant sa date limite */
export function snoozeTo(a: Pick<Alert, 'date'>, now: string) { const w = addDays(now, 7); if (!a.date || a.date <= now) return a.date ? addDays(now, 1) : w; const b = addDays(a.date, -2); return b > now ? b < w ? b : w : addDays(now, 1) }
/** Alertes distinctes : une même démarche liée à plusieurs projets ne compte qu'une fois */
export const unique = (l: Alert[]) => { const seen = new Set<string>(); return l.filter(a => { const k = a.key.startsWith('k') ? a.key : `${a.projectId}${a.key}`; return !seen.has(k) && !!seen.add(k) }) }
export type Level = 'urgent' | 'soon' | 'info'
export type Alert = { key: string; level: Level; text: string; date?: string; projectId?: string; page: Page | 'modifier'; event?: string }
export const LEVELS: Record<Level, string> = { urgent: 'Urgent', soon: 'Bientôt', info: 'À savoir' }
const PAGE: Record<string, Page> = { deadline: 'calendrier', task: 'taches', domain: 'site', chantier: 'chantiers', secret: 'acces', backup: 'infra', kbis: 'societe', invoice: 'argent', achat: 'amazon', mail: 'contacts', post: 'reseaux', doc: 'fichiers', rdv: 'calendrier', materiel: 'materiel' }

/** Tout ce qui demande une action, du plus urgent au moins urgent */
export const snoozed = (d: Data, now: string) => allAlerts(d, now).filter(a => (d.projects.find(p => p.id === a.projectId)?.snooze?.[a.key] ?? '') > now)
export const alerts = (d: Data, now: string) => allAlerts(d, now).filter(a => !((d.projects.find(p => p.id === a.projectId)?.snooze?.[a.key] ?? '') > now))
// Plusieurs écrans demandent la même liste pour les mêmes données : un seul calcul
const kept = new WeakMap<Data, { now: string; l: Alert[] }>()
function allAlerts(d: Data, now: string): Alert[] { const k = now + new Date().toISOString().slice(0, 16), h = kept.get(d); if (h?.now === k) return h.l; const l = findAlerts(d, now); kept.set(d, { now: k, l }); return l }
function findAlerts(d: Data, now: string): Alert[] {
  const out: Alert[] = [], add = (level: Level, key: string, projectId: string | undefined, page: Alert['page'], text: string, x: Partial<Alert> = {}) => out.push({ key, level, projectId, page, text, ...x })
  const open = new Set(d.money.filter(m => m.open && waiting(m, now)).map(m => m.id))
  const idle = new Set(d.projects.filter(p => p.status === 'pause').map(p => p.id))
  // Un projet en pause ne réclame plus rien, sauf ce qui coûte : factures, échéances, domaines et accès
  for (const e of events(d, now, addDays(now, 45)).filter(e => !idle.has(e.projectId ?? '') || ['invoice', 'deadline', 'domain', 'secret', 'doc'].includes(e.kind))) if (e.kind !== 'payment' && e.kind !== 'litige' && e.kind !== 'kbis' && !e.later && !(e.kind === 'invoice' && open.has(e.id)) && (e.kind !== 'rdv' || e.date <= addDays(now, 1)) && (e.kind === 'domain' || e.date <= addDays(now, 14))) add(e.kind === 'post' || idle.has(e.projectId ?? '') || e.kind === 'task' && d.tasks.find(t => t.id === e.id)?.wait !== undefined ? 'soon' : e.date < now ? 'urgent' : e.date <= addDays(now, 2) ? 'urgent' : 'soon', e.key, e.projectId, PAGE[e.kind], idle.has(e.projectId ?? '') ? `${e.title} (projet en pause)` : e.title, { date: e.date, event: e.key })
  for (const p of d.projects) {
    if (p.status === 'pause') continue
    // Un relevé d'une ancienne adresse, d'un ancien dépôt ou d'un ancien Supabase ne compte plus
    const co = d.companies.find(x => x.id === p.companyId)
    if (co?.kbisDate) { const end = addMonths(co.kbisDate, 3); if (end <= addDays(now, 14)) add(end < now ? 'urgent' : 'soon', 'k' + co.id, p.id, 'societe', `Renouveler le Kbis de ${co.name}`, { date: end, event: 'k' + co.id }) }
    const c = d.checks.find(x => x.id === p.id && safeUrl(x.url) === safeUrl(p.url)), g = d.sync.find(x => x.id === 'gh-' + p.id && !!parseRepo(p.repo)), sb = d.sync.find(x => x.id === 'sb-' + p.id && x.supabase?.ref === supabaseRef(p.supabase))?.supabase, mt = d.sync.filter(x => x.projectId === p.id && x.mail).reduce((s, x) => s + (x.mail!.top ?? 0), 0), ml = d.sync.filter(x => x.projectId === p.id && x.mail).reduce((s, x) => s + x.mail!.unread, 0)
    const calm = (p.maint ?? '') > new Date().toISOString()
    if (c && !c.ok && !calm) add('urgent', 'dn' + p.id, p.id, 'site', c.local ? `${hostOf(c.url)} ne répond pas à ton navigateur` : `${hostOf(c.url)} est en panne${c.error ? ` : ${c.error}` : ''}`)
    for (const w of c?.pages ?? []) if (!calm && !w.ok && p.watch?.some(x => x.url === w.url)) add('urgent', 'pg' + w.url, p.id, 'site', `Page à vérifier : ${w.url.replace(/^https?:\/\/[^/]+/, '') || '/'}${w.why ? `, ${w.why}` : ''}`)
    if (c?.sslExpires && daysBetween(now, c.sslExpires.slice(0, 10)) < 14) add('urgent', 'ssl' + p.id, p.id, 'site', 'Le certificat du site expire bientôt', { date: c.sslExpires.slice(0, 10) })
    if (c?.domainExpires && daysBetween(now, c.domainExpires.slice(0, 10)) < 30) add(daysBetween(now, c.domainExpires.slice(0, 10)) < 10 ? 'urgent' : 'soon', 'dom' + p.id, p.id, 'site', `Le nom de domaine ${hostOf(c.url)} expire bientôt`, { date: c.domainExpires.slice(0, 10) })
    for (const x of auditOf(c, p)) if (x.l === 'bad' && !x.pass) add(['fuite', 'index', 'cert'].includes(x.id) ? 'urgent' : 'soon', `au${x.id}${p.id}`, p.id, 'site', `${hostOf(c!.url)} : ${x.t[0].toLowerCase()}${x.t.slice(1)}`)
    if (g?.github && g.github.repo.toLowerCase() === parseRepo(p.repo)?.toLowerCase()) {
      const r = g.github
      if (['failure', 'timed_out', 'startup_failure'].includes(r.run?.result ?? '')) add('urgent', 'ci' + p.id, p.id, 'code', `Tests en échec sur ${r.run!.branch}, ${ago(r.run!.at)}`)
      if (['failure', 'error'].includes(r.deploy?.state ?? '')) add('urgent', 'dep' + p.id, p.id, 'code', `Déploiement en échec (${r.deploy!.env})`)
      if (r.pulls?.length) add('info', 'pr' + p.id, p.id, 'code', `${r.pulls.length} demande${r.pulls.length > 1 ? 's' : ''} de fusion à relire`)
      if (r.issues?.length) add('info', 'is' + p.id, p.id, 'code', `${r.issues.length} problème${r.issues.length > 1 ? 's' : ''} signalé${r.issues.length > 1 ? 's' : ''} sur GitHub`)
    }
    if (g?.error) add('soon', 'ge' + p.id, p.id, 'code', g.error)
    if (sb && !sb.ok) add('urgent', 'sb' + p.id, p.id, 'infra', 'Supabase ne répond pas')
    for (const s of d.sync) if (s.base && s.projectId === p.id) { const open = s.base.tables.filter(t => t.open).length; if (s.error) add('soon', 'dbe' + s.id, p.id, 'base', `La base ${s.base.name} n’a pas pu être lue`); else if (open) add('soon', 'dbo' + s.id, p.id, 'base', `${open} table${open > 1 ? 's' : ''} sans règle d’accès dans ${s.base.name}`) }
    for (const s of d.sync) if (s.base?.flow && s.projectId === p.id && Date.now() - Date.parse(s.base.flow.at) < 3 * 864e5) { for (const f of findings(s.base.flow)) if (f.l === 'warn') add('soon', `fl${s.id}${f.t.replace(/[\d\s.,%+-]+/g, '')}`, p.id, /erreur/.test(f.t) ? 'bugs' : 'base', f.t); for (const a of s.base.still?.l ?? []) if (a.s !== 'retard') add('soon', `au${s.id}${a.name}`, p.id, 'base', a.s === 'manque' ? `${a.name} n’a pas réagi à son déclencheur` : `${a.name} est programmée, mais son fichier a disparu`) }
    if (mt) add('soon', 'mt' + p.id, p.id, 'contacts', `${mt} mail${mt > 1 ? 's' : ''} important${mt > 1 ? 's' : ''} à traiter`)
    if (ml > mt) add('info', 'ml' + p.id, p.id, 'contacts', `${ml - mt} autre${ml - mt > 1 ? 's' : ''} message${ml - mt > 1 ? 's' : ''} non lu${ml - mt > 1 ? 's' : ''}`)
    const st = d.sync.find(x => x.id === 'st-' + p.id)
    for (const x of st?.sales?.live ? st.sales.disputes : []) add('urgent', 'li' + x.id, p.id, 'ventes', `Litige Stripe à traiter : ${cash(x.amount, x.currency)}`, { date: x.due?.slice(0, 10) })
    if (st?.sales && st.sales.failed30 >= 3) add('soon', 'fa' + p.id, p.id, 'ventes', `${st.sales.failed30} paiements échoués en 30 jours`)
    if (st?.sales && daysBetween(st.at.slice(0, 10), now) >= 3) add('soon', 'sv' + p.id, p.id, 'ventes', `Ventes non lues depuis ${daysBetween(st.at.slice(0, 10), now)} jours`)
    if (st?.error) add('soon', 'se' + p.id, p.id, 'ventes', st.error)
    const m = missing(p, d).length
    if (m && !p.by) add('info', 'mi' + p.id, p.id, 'apercu', `Dossier à compléter : ${m} point${m > 1 ? 's' : ''}`)
  }
  for (const i of d.items) if (isLow(i) && !idle.has(i.projectId ?? '')) add(i.stock === 0 ? 'urgent' : 'soon', 'st' + i.id, i.projectId, 'produits', i.stock ? `Stock bas : ${i.title} (${i.stock})` : `Rupture de stock : ${i.title}`)
  for (const p of d.projects) if (p.status !== 'pause') { const l = d.items.filter(i => i.type === 'bug' && i.projectId === p.id && i.state !== 'corrige'), hard = l.filter(i => i.level === 'haut'); if (hard.length > 2) add('urgent', 'bz' + p.id, p.id, 'bugs', `${hard.length} bugs bloquants : ${hard.slice(0, 2).map(i => i.title.charAt(0).toLowerCase() + i.title.slice(1)).join(', ')}…`); else for (const i of hard) add('urgent', 'bg' + i.id, p.id, 'bugs', `Bug bloquant : ${i.title}`); if (l.length > hard.length) add('info', 'bn' + p.id, p.id, 'bugs', `${l.length - hard.length} bug${l.length - hard.length > 1 ? 's' : ''} à corriger`) }
  for (const i of d.items) if (i.type === 'offre' && d.projects.find(p => p.id === i.projectId)?.status !== 'pause') for (const f of flags(i, d.items)) add(f.level, f.key + i.id, i.projectId, 'amazon', f.text)
  for (const i of d.items) if (i.type === 'reseau' && d.projects.some(p => p.id === i.projectId && p.status !== 'pause')) { const b = behind(i, now); if (b !== null && b > 0) add('info', 'rs' + i.id, i.projectId, 'reseaux', `${NETS[i.net ?? '']?.[0] ?? 'Réseau'} : rien publié depuis ${daysBetween(i.last!, now)} jours`) }
  // Une alerte déjà transformée en tâche n'apparaît qu'une fois
  const keys = new Set(out.map(a => a.key)), twin = new Set(d.tasks.filter(t => t.from && keys.has(t.from)).map(t => 't' + t.id))
  const rank = ['urgent', 'soon', 'info']
  return out.filter(a => !twin.has(a.key)).sort((a, b) => rank.indexOf(a.level) - rank.indexOf(b.level) || (a.date ?? '9').localeCompare(b.date ?? '9'))
}
/** Part du dossier déjà remplie, en % */
export function completeness(p: Project, d: Data) {
  const l = checklist(p, d)
  return l.length ? Math.round(l.filter(x => x.done).length / l.length * 100) : 100
}
