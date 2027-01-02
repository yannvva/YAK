import { ENGINE, judge, type Engine, type Look } from '../../commun/connexion.js'
import { points, type Appli } from './appli.ts'
import { local } from './local.ts'
import { ago, hostOf, today } from './logic.ts'
import { basesIn, linksText, ties, type Links } from './liens.ts'
import { alive, flowText, mapOf, traces, type Autos, type Flow } from './suivi.ts'
import { basesOf } from './bases.ts'
import { fold } from './quick.ts'
import { inWork, radarText, type Radar, type Tidy } from './radar.ts'
import type { Data } from '../types.ts'
/* Ce que l'agent peut vérifier sur cet ordinateur : bases, projets, applications, fichiers inutiles. Des constats, jamais une clé ni une fiche de client. */
export const LOCAL_RULES = `

<ordinateur>
Tu peux vérifier toi-même l'état réel des projets, des bases de données et des applications. Mets dans need :
- « bases: tout » ou « bases: nom du projet » : tables, nombre de lignes, dernière donnée, sécurité, vitesse, lus à l'instant.
- « suivi: nom du projet ou de la base » : ce qui se crée vraiment dans une base reliée (nouveaux utilisateurs, commandes, contenus, erreurs, sur 24 h, 7 et 30 jours), les tâches automatiques et la trace qu'elles y laissent. À lire avant de parler d'activité ou de croissance.
- « liens: tout » ou « liens: nom de la base ou du projet » : quels projets lisent ou écrivent dans chaque base d'après leur code, table par table, qui a changé ce code et quand, et ce qui n'est pas encore sur GitHub. À lire avant de conseiller de changer une table.
- « ordinateur: tout » : projets qui tournent, ports, branches, travail pas encore envoyé sur GitHub.
- « application: nom » : version de l'app mobile, version sur l'App Store, mises à jour, points à corriger.
- « ménage: nom » : fichiers inutiles repérés dans le code d'un projet.
Fais-le dès qu'il demande de vérifier, contrôler, analyser ou faire le point sur une base, un projet de son ordinateur ou une application. Cite les chiffres lus. Le contenu des fiches ne t'est jamais donné : si c'est nécessaire, dis-lui d'ouvrir la page Bases de données.
</ordinateur>`
export const askedLocal = (n: string) => { const m = n.match(/^(bases?|suivis?|liens?|ordinateur|applications?|m[ée]nage)\s*:\s*(.*)$/i); return m ? { what: fold(m[1]).replace(/s$/, '') as 'base' | 'suivi' | 'lien' | 'ordinateur' | 'application' | 'menage', name: m[2].trim() } : null }
const near = (name: string, ...l: (string | undefined)[]) => { const n = fold(name).replace(/[^a-z0-9]/g, ''); return !n || /^(tout|toute|tou|all)s?$/.test(n) || l.some(x => { const y = fold(x ?? '').replace(/[^a-z0-9]/g, ''); return !!y && (y.includes(n) || n.includes(y) && y.length > 3) }) }
export async function lookLocal(q: NonNullable<ReturnType<typeof askedLocal>>, d: Pick<Data, 'sync' | 'projects'>): Promise<string> {
  const pn = (id: string) => d.projects.find(p => p.id === id)?.name
  if (q.what === 'base') { const l = d.sync.filter(s => s.base && near(q.name, pn(s.projectId), s.base.name)).slice(0, 8); if (!l.length) return 'Aucune base reliée pour ce nom. Il peut les relier dans Bases de données, « Connexion directe ».'
    return (await Promise.all(l.map(async s => { const b = s.base!; let tables = b.tables, P = b.points ?? [], when = `lue ${ago(s.at)}`, last = b.last; if (b.src) try { const r = await local<Look>('acces/lire', { id: b.src }); tables = r.tables; P = judge(r); last = r.last; when = `lue à l'instant le ${today()}` } catch (e) { return `### ${pn(s.projectId) ?? b.name}\nLecture impossible : ${(e as Error).message}` } return `### ${pn(s.projectId) ?? b.name}, ${ENGINE[b.engine as Engine] ?? b.kind} (${b.name}), ${when}\n${tables.length} tables, ${tables.reduce((n, t) => n + t.r, 0)} lignes${last ? `, dernière donnée ${last.slice(0, 16).replace('T', ' ')}` : ''}${b.users ? `, ${b.users} comptes` : ''}\nContrôles : ${P.map(x => `[${x.l}] ${x.t}${x.d ? ` (${x.d})` : ''}`).join(' ; ') || 'aucun'}\nTables : ${[...tables].sort((a, c) => c.r - a.r).slice(0, 40).map(t => `${t.n} ${t.r}`).join(', ')}` }))).join('\n\n') }
  if (q.what === 'suivi') { const l = basesOf({ sync: d.sync, secrets: [] }).filter(b => b.kind === 'direct' && b.src && near(q.name, b.name, d.projects.find(p => p.id === b.projectId)?.name)); if (!l.length) return 'Aucune base reliée en direct ne porte ce nom.'; const r = await local<Links>('acces/liens', { dirs: d.projects.flatMap(p => p.local ?? []) }), all = basesIn(r, d.projects), out: string[] = []; for (const b of l.slice(0, 3)) { const f = await local<Flow>('acces/suivi', { id: b.src }), m = mapOf(all, b), a = m ? await local<Autos>('acces/autos', { dirs: m.apps.filter(x => x.mine.length).map(x => x.path) }) : null; out.push(flowText(b.name, f, m && a ? traces(f, a, m) : [], alive(f, a, m))) } return out.join('\n\n') }
  if (q.what === 'lien') { const r = await local<Links>('acces/liens', { dirs: d.projects.flatMap(p => p.local ?? []), hosts: [...new Set(d.projects.map(p => hostOf(p.url)).filter(Boolean))] }), all = basesIn(r, d.projects).filter(b => b.apps.some(a => a.mine.length)), l = all.filter(b => near(q.name, b.name, ...b.apps.flatMap(a => [a.label, a.project?.name]))), T = ties(r, d.projects, hostOf); return linksText(l.length ? l : all) + (T.length ? `\n\nProjets reliés entre eux : ${T.map(t => `${t.a.label} → ${t.b} (${t.why})`).join(' ; ')}` : '') + '\nLimite : vu dans le code de cet ordinateur seulement, pas les modifications faites à la main dans la console.' }
  const r = await local<Radar>('radar', { known: d.projects.flatMap(p => p.local ?? []) })
  if (q.what === 'ordinateur') { const l = near('', q.name) || near(q.name, 'tout') ? r.list : r.list.filter(x => near(q.name, x.name, x.path)); return radarText({ ...r, list: l.length ? l : r.list }) + `\nTravail pas à l'abri : ${r.list.filter(x => x.git && (x.git.dirty || x.git.ahead) && inWork(x)).map(x => `${x.name} (${x.git!.dirty} fichiers, ${x.git!.ahead} commits)`).join(', ') || 'aucun'}` }
  const one = r.list.filter(x => (q.what !== 'application' || x.expo) && near(q.name, x.name, d.projects.find(p => p.local === x.path)?.name))[0]; if (!one) return q.what === 'application' ? 'Aucune application mobile Expo de ce nom sur cet ordinateur.' : 'Projet introuvable sur cet ordinateur.'
  if (q.what === 'application') { const a = await local<Appli>('radar/projet', { what: 'appli', path: one.path }); return `### ${a.name} (${one.path})\nVersion ici ${a.version}, App Store ${a.apple?.version ?? 'non publiée'}${a.apple?.at ? ` du ${a.apple.at.slice(0, 10)}` : ''}, Expo ${a.sdk}, ${a.code.files} fichiers, ${a.code.lines} lignes, ${a.code.tests} tests\n${points(a, one.git?.dirty).map(x => `[${x.l}] ${x.t}${x.d ? ` : ${x.d}` : ''}`).join('\n')}` }
  const t = await local<Tidy>('radar/projet', { what: 'menage', path: one.path }); return `### ${one.name} : ${t.files} fichiers, ${t.lines} lignes\n${t.items.slice(0, 40).map(i => `${i.sure ? 'inutile' : 'à vérifier'} : ${i.f} (${i.why})`).join('\n') || 'Rien d’inutile trouvé.'}`
}
