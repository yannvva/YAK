import type { Check, Day, Incident, Place, Project } from '../types.ts'
import type { AuditItem } from '../../commun/audit.js'
import { sameSlow } from '../../commun/record.js'
export { sameSlow }
import { addDays, daysBetween, hostOf } from './logic.ts'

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
/** Relevés à écarter du temps de réponse, même ceux d'avant cette règle */
export function noise(all: Check[]): Set<string> {
  const out = new Set<string>(), l = all.filter(c => c.hist?.length); if (l.length < 2) return out
  for (const h of l[0].hist!) { const t = Date.parse(h.at), same = l.flatMap(c => { const x = c.hist!.find(y => Math.abs(Date.parse(y.at) - t) < 45_000); return x ? [{ c, ms: x.ms, at: x.at }] : [] }); if (same.length > 1 && sameSlow(same)) same.forEach(x => out.add(x.c.id + x.at)) }
  return out
}
/** Temps de réponse : habituel, médian, et celui que 95 tests sur 100 ne dépassent pas */
export function speed(c: Check, skip?: Set<string>) { const l = (c.hist ?? []).filter(x => x.ok && x.ms !== null && !x.net && !skip?.has(c.id + x.at)).map(x => x.ms!).sort((a, b) => a - b); return l.length ? { avg: Math.round(l.reduce((s, x) => s + x, 0) / l.length), p95: l[Math.min(l.length - 1, Math.ceil(l.length * .95) - 1)], med: l[Math.floor(l.length / 2)], n: l.length } : null }
/** Une case par jour, la plus ancienne d'abord ; null quand rien n'a été testé */
export function bars(c: Check, span: Span, now = new Date()): { d: string; day: Day | null; inc: number }[] {
  const t = now.toISOString().slice(0, 10); return Array.from({ length: +span }, (_, i) => { const d = addDays(t, i + 1 - +span); return { d, day: c.days?.find(x => x.d === d) ?? null, inc: (c.inc ?? []).filter(x => x.at.slice(0, 10) <= d && (x.end ?? now.toISOString()).slice(0, 10) >= d).length } })
}
export const pct = (n: number | null) => n === null ? '—' : `${(Math.floor(n * 100) / 100).toLocaleString('fr-FR')} %`
/** Note simple, expliquée : ce qui compte et ce qui l'abaisse */
export function health(c: Check, now: string, score?: number, skip?: Set<string>): { level: 'bon' | 'moyen' | 'mauvais'; why: string[] } {
  const why: string[] = [], bad = !c.ok || c.pages?.some(x => !x.ok); if (!c.ok) why.push('site en panne'); const p = c.pages?.filter(x => !x.ok).length; if (p) why.push(`${p} page${p > 1 ? 's' : ''} à vérifier`)
  const u = uptime(c, '30'); if (u !== null && u < 99.5) why.push(`disponibilité de ${pct(u)} sur 30 jours`)
  for (const [l, s, n] of [['certificat', c.sslExpires, 21], ['domaine', c.domainExpires, 45]] as const) if (s) { const x = daysBetween(now, s.slice(0, 10)); if (x < n) why.push(x < 0 ? `${l} expiré` : `${l} à renouveler dans ${x} jours`) }
  const v = speed(c, skip); if (v && v.n > 4 && v.med > 1500) why.push('réponses lentes'); else if (v && v.n > 4 && v.p95 > 3000) why.push('réponses parfois lentes')
  const k = (c.audit?.items ?? []).filter(x => x.l === 'bad').length; if (k) why.push(`${k} défaut${k > 1 ? 's' : ''} au diagnostic`); if (score !== undefined && score < 50) why.push(`vitesse Google de ${score} sur 100`)
  return { level: bad ? 'mauvais' : why.length ? 'moyen' : 'bon', why }
}
const cell = (s: string) => /^[=+\-@]/.test(s) ? `"'${s.replaceAll('"', '""')}"` : `"${s.replaceAll('"', '""')}"`
export function incidentCsv(l: { site: string; x: Incident; cause?: string }[]) {
  const f = (s: string) => new Date(s).toLocaleString('fr-FR', { dateStyle: 'short', timeStyle: 'short' }); return '\ufeff' + [['Site', 'Type', 'Début', 'Fin', 'Durée en minutes', 'Constat', 'Page', 'Cause notée'].map(cell), ...l.map(({ site, x, cause }) => [site, INC_LABEL[x.kind], f(x.at), x.end ? f(x.end) : 'en cours', String(minutes(x)), x.why, x.url ?? '', cause ?? ''].map(cell))].map(r => r.join(';')).join('\r\n') + '\r\n'
}

const bits = (n: number) => { let k = 0; for (let x = n >>> 0; x; x >>>= 1) k += x & 1; return k }
/** Part des heures où le site a vraiment été testé, depuis le premier relevé de la période. Une disponibilité ne vaut que sur ce temps-là. */
export function coverage(c: Check, span: Span, now = new Date()): { pct: number; tests: number; days: number } | null {
  const since = from(span, now), local = (s: string) => { const d = new Date(s); return `${d.toLocaleDateString('sv-SE')} ${d.getHours()}` }, seen = new Map<string, Set<string>>()
  for (const h of c.hist ?? []) if (h.at >= since) { const [d, k] = local(h.at).split(' '); seen.set(d, (seen.get(d) ?? new Set()).add(k)) }
  const today = now.toLocaleDateString('sv-SE'), d0 = span === '1' ? '' : addDays(today, 1 - +span), l = (c.days ?? []).filter(x => x.d >= d0)
  const tests = span === '1' ? (c.hist ?? []).filter(x => x.at >= since && !x.off).length : l.reduce((n, x) => n + x.n, 0); if (!tests) return null
  const hours = span === '1' ? [...seen.values()].reduce((n, x) => n + x.size, 0) : l.reduce((n, x) => n + Math.max(x.h ? bits(x.h) : 0, seen.get(x.d)?.size ?? 0, x.h || seen.has(x.d) ? 0 : Math.min(24, x.n)), 0)
  const days = span === '1' ? 1 : daysBetween(l[0].d, today) + 1, total = span === '1' ? 24 : (days - 1) * 24 + now.getHours() + 1
  return { pct: Math.min(100, Math.round(hours / total * 100)), tests, days }
}
export const GROUPS: Record<AuditItem['g'], string> = { securite: 'Sécurité', google: 'Présence sur Google', vitesse: 'Vitesse', mail: 'E-mails du domaine', liens: 'Liens' }
/** Point accepté tel quel : il ne compte plus, et reste visible dans le diagnostic */
export const passKey = (id: string) => 'diag-' + id
export const auditOf = (c: Check | undefined, p: Project) => (c?.audit?.items ?? []).map(x => ({ ...x, pass: x.l !== 'ok' && !!p.skip?.includes(passKey(x.id)) }))
/** Note sur 100 : un défaut retire 15 points, un point à améliorer 5. Les conseils ne retirent rien. */
export function mark100(c: Check | undefined, p: Project): number | null { if (!c?.audit) return null; const l = auditOf(c, p).filter(x => !x.pass); return Math.max(0, 100 - 15 * l.filter(x => x.l === 'bad').length - 5 * l.filter(x => x.l === 'warn').length) }
/** Défauts qui ne peuvent pas attendre */
const HOT = new Set(['fuite', 'index', 'cert', 'https'])
export type Todo1 = { key: string; lvl: 0 | 1 | 2; title: string; why: string; how: string; kind: 'panne' | 'page' | 'domaine' | 'certificat' | 'diag' | 'local'; id?: string; ps: Project[] }
/** Tout ce qui demande une action, le plus grave d'abord. Un même défaut sur plusieurs sites ne fait qu'une ligne. */
export function actions(l: { p: Project; c: Check }[], now: string): Todo1[] {
  const out: Todo1[] = [], iso = new Date().toISOString()
  for (const { p, c } of l) {
    const calm = (p.maint ?? '') > iso, host = hostOf(c.url)
    if (!c.ok && !calm) out.push({ key: 'dn' + p.id, lvl: 0, kind: 'panne', ps: [p], title: c.local ? `${host} ne répond pas à ton navigateur` : `${host} est en panne`, why: c.error ?? '', how: c.local ? 'Ouvre le lien pour vérifier : certains sites bloquent ce test.' : 'Regarde le dernier déploiement, puis l’état de ton hébergeur.' })
    if (!calm) for (const x of c.pages ?? []) if (!x.ok) out.push({ key: 'pg' + x.url, lvl: 0, kind: 'page', ps: [p], title: `Page à vérifier : ${host}${x.url.replace(/^https?:\/\/[^/]+/, '')}`, why: x.why ?? '', how: 'Ouvre la page et compare avec ce qu’elle doit afficher.' })
    for (const [kind, s, hot, soon] of [['domaine', c.domainExpires, 15, 45], ['certificat', c.sslExpires, 10, 21]] as const) if (s) { const n = daysBetween(now, s.slice(0, 10)); if (n < soon) { const seller = p.registrar || c.registrar; out.push({ key: kind + p.id, lvl: n < hot ? 0 : 1, kind, ps: [p], title: `${kind === 'domaine' ? 'Nom de domaine' : 'Certificat'} ${host} : ${n < 0 ? 'expiré' : n === 0 ? 'expire aujourd’hui' : `expire dans ${n} jour${n > 1 ? 's' : ''}`}`, why: `Le ${s.slice(0, 10).split('-').reverse().join('/')}${kind === 'domaine' && seller ? `, chez ${seller}` : ''}`, how: kind === 'domaine' ? 'Vérifie que le renouvellement automatique est actif et que la carte de paiement est valable. Sans domaine, le site et les mails s’arrêtent.' : 'La plupart des hébergeurs le renouvellent seuls. S’il ne bouge pas, relance-le chez eux.' }) } }
    for (const x of auditOf(c, p)) if (!x.pass && (x.l === 'bad' || x.l === 'warn')) { const had = out.find(o => o.kind === 'diag' && o.id === x.id && (x.l === 'bad') === (o.lvl < 2) && o.title === x.t); if (had) { had.ps.push(p); had.why = ''; continue } out.push({ key: `diag-${x.id}-${p.id}`, id: x.id, lvl: x.l === 'bad' ? HOT.has(x.id) ? 0 : 1 : 2, kind: 'diag', ps: [p], title: x.t, why: x.d ?? '', how: x.h ?? '' }) }
  }
  return out.sort((a, b) => a.lvl - b.lvl || b.ps.length - a.ps.length)
}
/** Texte à donner à un outil de code ou à un développeur */
export function auditText(p: Project, c: Check): string {
  const l = auditOf(c, p).filter(x => !x.pass && x.l !== 'ok'), part = (k: string, t: string) => { const r = l.filter(x => x.l === k); return r.length ? `\n\n## ${t}\n${r.map(x => `- ${x.t}${x.d ? ` (${x.d})` : ''}${x.h ? `\n  Correction : ${x.h}` : ''}`).join('\n')}` : '' }
  return `# ${c.url} : diagnostic du ${(c.audit?.at ?? '').slice(0, 10).split('-').reverse().join('/')}\nCorrige ces points sans casser le reste, puis vérifie chacun d’eux.${part('bad', 'À corriger')}${part('warn', 'À améliorer')}${part('info', 'Conseils')}`
}
/** Projets de cet ordinateur : service arrêté, dossier absent, travail qui n'existe qu'ici */
export function localActions(l: { p: Project; s: Place }[], now: string): Todo1[] {
  const iso = new Date().toISOString(), out: Todo1[] = [], put = (p: Project, id: string, lvl: 0 | 1 | 2, title: string, why: string, how: string) => out.push({ key: `loc-${id}-${p.id}`, lvl, kind: 'local', ps: [p], title, why, how })
  for (const { p, s } of l) {
    if (!s.found) { put(p, 'dossier', 1, `${p.name} : dossier illisible`, s.error ?? '', p.repo ? 'Clique sur « Lancer » : YAK télécharge la dernière version depuis GitHub. Ou corrige le chemin dans la fiche du projet.' : 'Corrige le chemin dans la fiche du projet, rubrique Hébergeur, domaine et technique.'); continue }
    if (s.url && s.ok === false && !((p.maint ?? '') > iso)) put(p, 'service', 1, `${p.name} : le service local ne répond pas`, `${s.url.replace(/^https?:\/\//, '')}${s.why ? `, ${s.why.toLowerCase()}` : ''}`, 'Clique sur « Lancer » dans la liste des projets de cet ordinateur.')
    if (s.git === null) put(p, 'git', 2, `${p.name} : aucun historique Git`, '', 'Crée un dépôt privé : aujourd’hui, une erreur ou une panne de disque efface tout.')
    else if (s.git) { const old = s.git.last ? daysBetween(s.git.last.slice(0, 10), now) : 0; if (s.git.dirty >= 10 || s.git.dirty && old >= 3) put(p, 'dirty', 2, `${p.name} : ${s.git.dirty} fichier${s.git.dirty > 1 ? 's' : ''} modifié${s.git.dirty > 1 ? 's' : ''} non enregistré${s.git.dirty > 1 ? 's' : ''}`, old > 0 ? `Dernier enregistrement il y a ${old} jour${old > 1 ? 's' : ''}` : '', 'Fais un commit, puis envoie-le sur GitHub : ce travail n’existe que sur cet ordinateur.'); else if (s.git.ahead) put(p, 'push', 2, `${p.name} : ${s.git.ahead} commit${s.git.ahead > 1 ? 's' : ''} pas encore sur GitHub`, '', 'Envoie-les pour avoir une copie hors de cet ordinateur.') }
  }
  return out
}
