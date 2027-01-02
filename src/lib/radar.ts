import type { Project } from '../types.ts'
import { ago } from './logic.ts'
export type LogRef = { id: string; name: string; at: string; size?: number; errs?: number }
export type Box = { id: string; name: string; image: string; state: string; ports: number[] }
export type Found = { path: string; name: string; on: boolean; git: { branch: string; dirty: number; ahead: number; behind: number; last?: string; msg?: string; edit?: string; repo: string | null; sha?: string; commits?: { sha: string; at: string; msg: string }[]; /** fichiers modifiés, du plus récent au plus ancien */ files?: { f: string; at: string }[]; /** branche principale, et écart avec elle au dernier échange avec GitHub */ main?: string; off?: { more: number; less: number }; heard?: string; /** historique partagé entre dossiers de travail */ store?: string } | null; version?: string; pkg?: string; born?: string; /** dernier fichier touché, sans Git */ touch?: { f: string; at: string }; procs: { pid: number; cmd: string; kind: string; since?: string; cpu: number; mem: number; ports: number[]; tty: boolean }[]; docker: Box[]; ports: { port: number; http?: number; ms?: number; title?: string }[]; logs: LogRef[]; errs: number; seen?: string; terminal: boolean; expo?: boolean; /** image du projet dans son dossier */ logo?: { f: string; at: number } }
export type Radar = { apps?: string[]; at: string; full: boolean; folders: string[]; list: Found[]; other: { name: string; ports: number[]; kind: string; known: boolean }[]; docker: Box[] }
const BAD = /\b(error|erreur|fatal|exception|traceback|econnrefused|eaddrinuse|unhandled|panic|failed|échec)\b/i, FINE = /\b0 (errors?|erreurs?|failed)\b|no errors?\b|errors?: 0\b/i
export const faults = (l: string) => BAD.test(l) && !FINE.test(l)
const WEEK = 7 * 864e5
/** Un fichier modifié ou un commit dans la semaine, avec du travail pas encore à l'abri ou non */
export const inWork = (x: Found, now = Date.now()) => [x.git?.edit, x.git?.last].some(d => !!d && now - Date.parse(d) < WEEK)
export const lately = (x: Found, day: string) => !!x.seen && Date.parse(day) - Date.parse(x.seen) < WEEK
const clean = (p: string) => p.replace(/\/+$/, '').toLowerCase()
/** Le projet de YAK qui correspond à un dossier : même chemin d'abord, sinon même dépôt s'il n'a pas de dossier à lui */
export const matchOf = (x: Found, l: Project[], repo: (r?: string) => string | null | undefined) => l.find(p => clean(p.local!) === clean(x.path)) ?? l.find(p => clean(x.path).startsWith(clean(p.local!) + '/') || clean(p.local!).startsWith(clean(x.path) + '/') && !!x.git?.repo && repo(p.repo)?.toLowerCase() === x.git.repo.toLowerCase())
/** Résumé en texte, à coller dans un agent ou une note */
export const radarText = (d: Radar) => [`État de l’ordinateur, ${new Date(d.at).toLocaleString('fr-FR')}`, ...([['En marche', d.list.filter(x => x.on)], ['Travail en cours', d.list.filter(x => !x.on && inWork(x))]] as const).flatMap(([t, l]) => l.length ? ['', `## ${t}`, ...l.map(x => `- ${x.name}${x.version ? ` ${x.version}` : ''} (${x.path})${x.ports.length ? `, port ${x.ports.map(p => p.port).join(', ')}` : ''}${x.git ? `, branche ${x.git.branch}, ${x.git.dirty} non enregistrés, ${x.git.ahead} à envoyer${x.git.last ? `, dernier commit ${ago(x.git.last)}` : ''}` : ''}${x.errs ? `, ${x.errs} erreurs au journal` : ''}`)] : [])].join('\n')

/** Réponse de GitHub pour un dossier */
export type Remote = { at: string; main?: string; head?: string; whole: boolean; unseen: boolean; less?: number; more?: number; branch: 'ok' | 'retard' | 'absente' }
/** Dernier vrai changement d'un dossier : fichier en cours, sinon commit */
export const changed = (x: Found): { at: string; what: string } | null => { const g = x.git, f = g?.files?.[0]; if (f && (!g!.last || f.at > g!.last)) return { at: f.at, what: f.f }; if (g?.last) return { at: g.last, what: g.msg ?? 'commit' }; return x.touch ? { at: x.touch.at, what: x.touch.f } : null }
/** Les dossiers qui contiennent le même projet : même dépôt GitHub, même historique, ou même nom de paquet sans dépôt */
export function copiesOf(x: Found, l: Found[]): Found[] {
  const same = (a: Found, b: Found) => !!a.git?.repo && a.git.repo.toLowerCase() === b.git?.repo?.toLowerCase() || !!a.git?.store && a.git.store === b.git?.store || !!a.pkg && a.pkg === b.pkg && !/^(app|web|client|server|frontend|backend|my-app|vite-project|react-example|project)$/i.test(a.pkg) && !(a.git?.repo && b.git?.repo)
  return l.filter(y => y.path === x.path || same(x, y)).sort((a, b) => (changed(b)?.at ?? '').localeCompare(changed(a)?.at ?? ''))
}
export type Verdict = { lvl: 'ok' | 'warn' | 'bad' | 'none'; t: string; why: string }
const days = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 864e5), S = (n: number) => n > 1 ? 's' : ''
/** Est-ce la bonne version ? La plus récente des copies de cet ordinateur, et à jour avec GitHub. Le doute est dit, jamais caché. */
export function verdict(x: Found, l: Found[], r?: Remote): Verdict {
  const c = copiesOf(x, l), top = c[0], mine = changed(x), best = changed(top), g = x.git
  const gap = top.path !== x.path && mine && best ? Date.parse(best.at) - Date.parse(mine.at) : 0
  if (gap > 36e5) { const n = days(best!.at, mine!.at); const w = n > 0 ? `${n} jour${S(n)}` : 'quelques heures'; if (g && top.git && g.branch !== top.git.branch) return { lvl: 'warn', t: 'Autre branche plus récente', why: `${top.path}, branche ${top.git.branch}, a changé ${w} après celle-ci (${g.branch}). C’est normal si tu travailles sur les deux.` }; return { lvl: 'bad', t: 'Une copie plus récente existe', why: `${top.path} a changé ${w} après celle-ci.` } }
  if (!g) return { lvl: 'none', t: 'Version non vérifiable', why: 'Ce dossier n’a pas d’historique Git : impossible de savoir s’il est à jour.' }
  if (r) {
    if (r.unseen) return { lvl: 'bad', t: 'GitHub a une version plus récente', why: `La branche ${r.main ?? 'principale'} de GitHub contient des commits jamais reçus ici.${g.dirty ? ' Enregistre ton travail avant de les récupérer.' : ''}` }
    if (!r.whole && r.less) return { lvl: 'warn', t: `${r.less} commit${S(r.less)} de retard sur GitHub`, why: `La branche ${g.branch} n’a pas tout ce qui est dans ${r.main ?? 'la branche principale'}.` }
    if (r.branch === 'retard') return { lvl: 'warn', t: 'Ta branche est en retard', why: `GitHub a des commits de plus sur ${g.branch}.` }
    return { lvl: 'ok', t: 'Bonne version', why: `À jour avec GitHub${r.more ? `, ${r.more} commit${S(r.more)} de plus ici` : ''}${g.dirty ? `, et ${g.dirty} fichier${S(g.dirty)} pas encore enregistré${S(g.dirty)}` : ''}${c.length > 1 ? `. C’est la plus récente des ${c.length} copies` : ''}.` }
  }
  if (g.behind || g.off?.less) { const n = g.behind || g.off!.less; return { lvl: 'warn', t: `${n} commit${S(n)} de retard`, why: `Par rapport à ${g.behind ? 'sa branche sur GitHub' : g.main}, au dernier échange${g.heard ? `, ${ago(g.heard)}` : ''}.` } }
  if (!g.repo) return { lvl: 'none', t: 'Jamais relié à GitHub', why: 'Seule cette copie existe : aucune autre version à comparer.' }
  return { lvl: 'none', t: c.length > 1 ? `La plus récente des ${c.length} copies` : 'Seule copie ici', why: `Pas encore comparée avec GitHub${g.heard ? `, dernier échange ${ago(g.heard)}` : ''}.` }
}

export type TidyItem = { f: string; size: number; at: string; kind: string; why: string; sure: boolean; tracked: boolean; dir?: boolean }
export type Tidy = { at: string; files: number; lines: number; tests: number; todo: number; langs: [string, number][]; big: { f: string; lines: number }[]; items: TidyItem[]; git: boolean; /** trop de fichiers : lecture incomplète, rien n'est sûr */ part?: boolean }
export const KINDS: Record<string, string> = { essai: 'Scripts d’essai', copie: 'Copies', double: 'Doublons', reste: 'Restes d’éditeur', systeme: 'Fichiers système', journal: 'Journaux', capture: 'Captures d’écran', genere: 'Dossiers générés', vide: 'Fichiers vides', note: 'Notes de travail', orphelin: 'Plus utilisés ?' }
export type Branch = { name: string; sha: string; at: string; who: string; msg: string; here: boolean; online: boolean; tree?: string; same?: boolean; more?: number; less?: number; merged?: boolean }
export type Branches = { main: string | null; cur: string | null; list: Branch[] }
export type Ready = { main: string; branch: string | null; stuck: boolean; more: number; less: number; files: { s: string; f: string }[]; risk: { f: string; why: string }[]; log: { sha: string; at: string; msg: string }[]; head: string; sent?: number }
/** Prochaine étape pour mettre ce dossier sur la version principale */
export const stepOf = (r: Ready): 'bloque' | 'danger' | 'enregistrer' | 'recevoir' | 'publier' | 'fini' => r.stuck || !r.branch ? 'bloque' : r.risk.length ? 'danger' : r.files.length ? 'enregistrer' : r.less ? 'recevoir' : r.more ? 'publier' : 'fini'
