import type { Check, Day, Incident } from '../types.ts'
import { addDays, daysBetween } from './logic.ts'

export type Span = '1' | '7' | '30' | '90'
export const SPANS: Record<Span, string> = { 1: '24 h', 7: '7 jours', 30: '30 jours', 90: '90 jours' }
export const INC_LABEL: Record<Incident['kind'], string> = { panne: 'Site en panne', lent: 'Site lent', page: 'Page à vérifier' }
const from = (span: Span, now: Date) => new Date(+now - +span * 864e5).toISOString()

/** Part des tests réussis sur la période, null si aucun test */
export function uptime(c: Check, span: Span, now = new Date()): number | null {
  if (span === '1') { const l = (c.hist ?? []).filter(x => x.at >= from('1', now) && !x.off); return l.length ? l.filter(x => x.ok).length / l.length * 100 : null }
  const d0 = addDays(now.toISOString().slice(0, 10), 1 - +span), l = (c.days ?? []).filter(x => x.d >= d0), n = l.reduce((s, x) => s + x.n, 0); return n ? l.reduce((s, x) => s + x.ok, 0) / n * 100 : null
}
/** Minutes d'un incident qui tombent dans la période */
export const minutes = (x: Incident, now = new Date(), since = '') => { const a = Math.max(Date.parse(x.at), since ? Date.parse(since) : 0), b = x.end ? Date.parse(x.end) : +now; return Math.max(0, Math.round((b - a) / 6e4)) }
export const lasted = (m: number) => m < 1 ? 'moins d’une minute' : m < 60 ? `${m} min` : m < 1440 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${String(m % 60).padStart(2, '0')}` : ''}` : `${Math.floor(m / 1440)} j${Math.floor(m % 1440 / 60) ? ` ${Math.floor(m % 1440 / 60)} h` : ''}`
/** Incidents qui touchent la période, le plus récent d'abord */
export const incidents = (c: Check, span: Span, now = new Date()) => (c.inc ?? []).filter(x => !x.end || x.end >= from(span, now)).sort((a, b) => +!b.end - +!a.end || b.at.localeCompare(a.at))
/** Pannes : temps d'arrêt sur la période et temps moyen de retour */
export function outage(l: Incident[], span: Span, now = new Date()) {
  const p = l.filter(x => x.kind === 'panne'), done = p.filter(x => x.end); return { down: p.reduce((s, x) => s + minutes(x, now, from(span, now)), 0), repair: done.length ? Math.round(done.reduce((s, x) => s + minutes(x), 0) / done.length) : null, count: p.length }
}
/** Temps de réponse : habituel, et celui que 95 tests sur 100 ne dépassent pas */
export function speed(c: Check) { const l = (c.hist ?? []).filter(x => x.ok && x.ms !== null).map(x => x.ms!).sort((a, b) => a - b); return l.length ? { avg: Math.round(l.reduce((s, x) => s + x, 0) / l.length), p95: l[Math.min(l.length - 1, Math.ceil(l.length * .95) - 1)] } : null }
/** Une case par jour, la plus ancienne d'abord ; null quand rien n'a été testé */
export function bars(c: Check, span: Span, now = new Date()): { d: string; day: Day | null; inc: number }[] {
  const t = now.toISOString().slice(0, 10); return Array.from({ length: +span }, (_, i) => { const d = addDays(t, i + 1 - +span); return { d, day: c.days?.find(x => x.d === d) ?? null, inc: (c.inc ?? []).filter(x => x.at.slice(0, 10) <= d && (x.end ?? now.toISOString()).slice(0, 10) >= d).length } })
}
export const pct = (n: number | null) => n === null ? '—' : `${(Math.floor(n * 100) / 100).toLocaleString('fr-FR')} %`
/** Note simple, expliquée : ce qui compte et ce qui l'abaisse */
export function health(c: Check, now: string, score?: number): { level: 'bon' | 'moyen' | 'mauvais'; why: string[] } {
  const why: string[] = [], bad = !c.ok || c.pages?.some(x => !x.ok); if (!c.ok) why.push('site en panne'); const p = c.pages?.filter(x => !x.ok).length; if (p) why.push(`${p} page${p > 1 ? 's' : ''} à vérifier`)
  const u = uptime(c, '30'); if (u !== null && u < 99.5) why.push(`disponibilité de ${pct(u)} sur 30 jours`)
  for (const [l, s, n] of [['certificat', c.sslExpires, 21], ['domaine', c.domainExpires, 45]] as const) if (s) { const x = daysBetween(now, s.slice(0, 10)); if (x < n) why.push(x < 0 ? `${l} expiré` : `${l} à renouveler dans ${x} jours`) }
  const v = speed(c); if (v && v.p95 > 2000) why.push('réponses lentes'); if (score !== undefined && score < 50) why.push(`vitesse Google de ${score} sur 100`)
  return { level: bad ? 'mauvais' : why.length ? 'moyen' : 'bon', why }
}
const cell = (s: string) => /^[=+\-@]/.test(s) ? `"'${s.replaceAll('"', '""')}"` : `"${s.replaceAll('"', '""')}"`
export function incidentCsv(l: { site: string; x: Incident; cause?: string }[]) {
  const f = (s: string) => new Date(s).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }); return '\ufeff' + [['Site', 'Type', 'Début', 'Fin', 'Durée en minutes', 'Constat', 'Page', 'Cause notée'].map(cell), ...l.map(({ site, x, cause }) => [site, INC_LABEL[x.kind], f(x.at), x.end ? f(x.end) : 'en cours', String(minutes(x)), x.why, x.url ?? '', cause ?? ''].map(cell))].map(r => r.join(';')).join('\r\n') + '\r\n'
}
