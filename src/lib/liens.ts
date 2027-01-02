import type { Project } from '../types.ts'
/* Carte des accès aux bases : ce que dit le code source de chaque projet de cet ordinateur. */
export type Op = 'r' | 'a' | 'm' | 's'
export type Spot = { f: string; l: number; k: 'app' | 'serveur' | 'script' }
export type Use = { base: string; t: string; n: Record<Op, number>; at: Record<Op, Spot[]> }
export type Push = { sha: string; who: string; at: string; msg: string; /** lignes d'écriture changées */ w: boolean; sent: boolean; f: string[]; n: number; t: string[]; rules?: boolean }
export type LinkApp = { path: string; name: string; repo?: string; nogit?: boolean; /** outils d'administration Firebase dans le code : accès complet, même si la clé est chez l'hébergeur */ server?: boolean; part?: boolean; files: number; bases: { base: string; name: string; admin: boolean; from: string }[]; use: Use[]; calls: { h: string; f: string; l: number }[]; rules: { f: string; sign: string; open: { t: string; w: boolean; ops: string[] }[] }[]; log: Push[]; dirty: { f: string; at: string; w: boolean; t: string[]; fresh?: boolean }[]; dirtyN?: number; people: { who: string; n: number; w: number; last: string }[] }
export type Links = { at: string; apps: LinkApp[]; news: { path: string; base: string; t: string; w: boolean; at: string; app?: boolean }[] }
export type Node = LinkApp & { /** nom montré */ label: string; project?: Project; copies: string[]; mine: Use[]; writes: string[]; reads: string[]; admin: boolean; kinds: string[] }
export type Point = { l: 'bad' | 'warn' | 'info'; t: string; d: string }
export const OPS: Record<Op, string> = { r: 'lit', a: 'ajoute', m: 'modifie', s: 'supprime' }
export const wrote = (u: Use) => u.n.a + u.n.m + u.n.s
export const tableName = (t: string) => t === '*' ? 'Table choisie à l’exécution' : t === '(comptes)' ? 'Comptes utilisateurs' : t.replace(/^…\//, 'sous-tables ')
/** Dossier rangé dans des archives */
export const isOld = (p: string) => /\/_?(archives?|archive-legacy|old|legacy)(\/|$)/i.test(p)
const clean = (p: string) => p.replace(/\/+$/, '').toLowerCase(), S = (n: number) => n > 1 ? 's' : ''
const lastOf = (a: LinkApp) => [a.log[0]?.at, a.dirty[0]?.at].filter(Boolean).sort().at(-1) ?? ''
/** Un projet présent en plusieurs copies ne compte qu'une fois : la plus récente parle pour les autres */
export function nodes(l: LinkApp[], ps: Project[]): Node[] {
  const by = new Map<string, LinkApp[]>(); for (const a of l) { const k = a.repo?.toLowerCase() ?? clean(a.path); by.set(k, [...by.get(k) ?? [], a]) }
  return [...by.values()].map(g => { const a = [...g].sort((x, y) => lastOf(y).localeCompare(lastOf(x)))[0], p = ps.find(x => x.local && g.some(y => clean(y.path) === clean(x.local!))) ?? ps.find(x => x.local && g.some(y => clean(y.path).startsWith(clean(x.local!) + '/'))); return { ...a, label: p && clean(p.local!) === clean(a.path) ? p.name : a.name, project: p, copies: g.filter(x => x !== a).map(x => x.path), mine: a.use, writes: [], reads: [], admin: false, kinds: [] } })
}
export type BaseMap = { id: string; engine: string; name: string; apps: Node[]; tables: { t: string; w: number; by: Map<string, Use> }[]; points: Point[]; writers: Node[]; log: (Push & { app: Node })[] }
const close = (a: string, b: string) => { if (a === b || Math.abs(a.length - b.length) > 1 || a.length < 6) return false; let i = 0; while (a[i] === b[i] && i < a.length) i++; return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i) }
/** Toutes les bases, et qui s'en sert. La plus partagée d'abord. */
export function basesIn(l: Links, ps: Project[]): BaseMap[] {
  const all = nodes(l.apps, ps), ids = [...new Set(all.flatMap(a => [...a.bases.map(b => b.base), ...a.use.map(u => u.base)]))].filter(b => !b.endsWith('|?')), refs = ids.map(i => i.slice(i.indexOf('|') + 1))
  return ids.map((id): BaseMap => {
    const [engine] = id.split('|'), ref = id.slice(id.indexOf('|') + 1), apps = all.filter(a => a.bases.some(b => b.base === id) || a.use.some(u => u.base === id)).map((a): Node => { const mine = a.use.filter(u => u.base === id); return { ...a, mine, writes: mine.filter(u => wrote(u)).map(u => u.t), reads: mine.filter(u => !wrote(u)).map(u => u.t), admin: a.bases.some(b => b.base === id && b.admin) || engine === 'firestore' && !!a.server && mine.length > 0, kinds: [...new Set(mine.flatMap(u => [...u.at.a, ...u.at.m, ...u.at.s, ...u.at.r].map(x => x.k)))] } }).sort((a, b) => b.writes.length - a.writes.length || b.mine.length - a.mine.length)
    const names = [...new Set(apps.flatMap(a => a.mine.map(u => u.t)))], tables = names.map(t => { const by = new Map(apps.flatMap(a => { const u = a.mine.find(x => x.t === t); return u ? [[a.path, u] as const] : [] })); return { t, by, w: [...by.values()].filter(wrote).length } }).sort((a, b) => b.w - a.w || b.by.size - a.by.size || a.t.localeCompare(b.t)), writers = apps.filter(a => a.writes.length), P: Point[] = [], add = (l: Point['l'], t: string, d: string) => P.push({ l, t, d })
    const typo = refs.find(r => close(r, ref)), weak = apps.every(a => !a.bases.find(b => b.base === id)?.admin); if (typo && weak && apps.length) add('bad', `Nom presque identique à « ${typo} »`, `Sans doute une faute de frappe dans ${apps.flatMap(a => a.bases.filter(b => b.base === id).map(b => `${a.label}, ${b.from}`)).slice(0, 2).join(' et ')}. Ce code viserait une base qui n’est pas la tienne.`)
    const R = apps.flatMap(a => a.rules.map(r => ({ a, r }))), signs = new Set(R.map(x => x.r.sign)); if (engine === 'firestore' && signs.size > 1) add('bad', `${signs.size} versions différentes des règles de sécurité`, `${R.map(x => x.a.label).join(', ')}. Publier l’une efface l’autre : garde un seul fichier.`)
    const free = [...new Set(R.flatMap(x => x.r.open.filter(o => o.w).map(o => o.t)))]; if (free.length) add('bad', `${free.length} table${S(free.length)} que tout le monde peut modifier`, `${free.slice(0, 6).join(', ')}, d’après ${R[0].r.f}.`)
    const many = tables.filter(t => t.w > 1 && t.t !== '*'); if (many.length) add('warn', `${many.length} table${S(many.length)} modifiée${S(many.length)} par plusieurs projets`, `${many.slice(0, 6).map(t => t.t).join(', ')}${many.length > 6 ? '…' : ''}. Changer leur format dans un projet peut casser les autres.`)
    const wait = writers.filter(a => !a.nogit && (a.dirty.some(d => d.w) || a.log.some(c => c.w && !c.sent))); if (wait.length) add('warn', `Écritures modifiées, pas encore sur GitHub`, wait.map(a => `${a.label} (${[a.dirty.filter(d => d.w).length && `${a.dirty.filter(d => d.w).length} fichier${S(a.dirty.filter(d => d.w).length)}`, a.log.filter(c => c.w && !c.sent).length && `${a.log.filter(c => c.w && !c.sent).length} commit${S(a.log.filter(c => c.w && !c.sent).length)}`].filter(Boolean).join(', ')})`).join(', '))
    const blind = writers.filter(a => a.writes.includes('*')); if (blind.length) add('info', `${blind.map(a => a.label).join(', ')} : table parfois choisie à l’exécution`, 'Le code peut écrire dans une table que l’analyse ne peut pas nommer. Considère que toutes sont possibles.')
    const keys = apps.filter(a => a.admin); if (keys.length > 1) add('info', `${keys.length} projets ont l’accès complet`, `${keys.map(a => a.label).join(', ')}. Leur code passe outre les règles de sécurité.`)
    const old = writers.filter(a => isOld(a.path)); if (old.length) add('warn', `${old.length} projet${S(old.length)} archivé${S(old.length)} peu${old.length > 1 ? 'vent' : 't'} encore écrire`, `${old.map(a => a.label).join(', ')}. S’il ne sert plus, retire sa clé.`)
    return { id, engine, name: ref, apps, tables, points: P, writers, log: apps.flatMap(app => app.log.filter(c => c.t.length || c.rules).map(c => ({ ...c, app }))).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 150) }
  }).sort((a, b) => b.writers.length - a.writers.length || b.apps.length - a.apps.length || b.tables.length - a.tables.length)
}
export type Tie = { a: Node; b: string; why: string; f?: string }
/** Un projet qui appelle le site d'un autre, ou qui partage sa base */
export function ties(l: Links, ps: Project[], hostOf: (u?: string) => string): Tie[] {
  const all = nodes(l.apps, ps), out: Tie[] = []; for (const a of all) for (const h of new Set(a.calls.map(c => c.h))) { const p = ps.find(x => hostOf(x.url).replace(/^www\./, '') === h); if (!p || a.project?.id === p.id) continue; const c = a.calls.filter(x => x.h === h); out.push({ a, b: p.name, why: `appelle ${h}, ${c.length} fichier${S(new Set(c.map(x => x.f)).size)}`, f: `${c[0].f}:${c[0].l}` }) } return out
}
/** Résumé pour l'agent, ou à coller dans une note */
export const linksText = (l: BaseMap[]) => l.map(b => `### Base ${b.name} (${b.engine}), ${b.apps.length} projets, ${b.writers.length} y écrivent\n${b.apps.map(a => `- ${a.label} (${a.path})${a.admin ? ', accès complet' : ''} : ${a.writes.length ? `écrit dans ${a.mine.filter(wrote).slice(0, 25).map(u => `${u.t} [${(['a', 'm', 's'] as Op[]).filter(o => u.n[o]).map(o => OPS[o]).join(', ')}]`).join(', ')}` : 'n’écrit pas'}${a.reads.length ? ` ; lit ${a.reads.slice(0, 20).join(', ')}` : ''}${a.log[0] ? ` ; dernier changement ${a.log[0].at.slice(0, 10)} par ${a.log[0].who}` : ''}`).join('\n')}\nÀ vérifier : ${b.points.map(p => `${p.t} (${p.d})`).join(' ; ') || 'rien'}\nDerniers changements des écritures : ${b.log.filter(c => c.w).slice(0, 8).map(c => `${c.at.slice(0, 10)} ${c.who}, ${c.app.label} : ${c.msg}${c.sent ? '' : ' (pas sur GitHub)'}`).join(' ; ') || 'aucun'}`).join('\n\n')
