import { NETS, STATES, type Agent, type Data, type Memory, type Part, type Project, type Skill } from '../types.ts'
import { unit } from './amazon.ts'
import { headOf, print, sections } from './brief.ts'
import { fold } from './quick.ts'
import { namedProjects, topicsOf, type Topic } from './answer.ts'
import { redact } from './clean.ts'

/*
 * Choix de ce qu'un agent lit. Le but : le moins de jetons possible sans perdre l'utile.
 * 1. Un projet cité dans la question passe devant ; les autres sont réduits à une ligne.
 * 2. Les parties proches de la question passent devant, dans la limite du budget.
 * 3. Seuls les souvenirs et savoir-faire utiles à la question sont joints.
 */
/** Estimation prudente : un jeton vaut environ 3,5 caractères en français */
export const tokens = (s: string) => Math.ceil(s.length / 3.5)
const STOP = new Set('avec dans pour quel quelle quels quelles est sont les des une que qui sur mon mes ton tes son ses par pas plus tous tout toute toutes fait faire moi ce cette ces mais donc comment pourquoi quand combien peux dois veux faut'.split(' '))
/** Mots utiles, ramenés à leur début pour rapprocher « facture » et « factures » */
const words = (s: string) => [...new Set(fold(s).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOP.has(w)).map(w => w.slice(0, 6)))]
const near = (q: string[], text: string) => { const t = new Set(words(text)); return q.filter(w => t.has(w)).length }

const HINT: Record<Part, string> = { alertes: 'urgent priorité problème attention semaine plan matin', societe: 'société siren kbis tva juridique administratif', liens: 'lien adresse site', taches: 'tâche plan semaine priorité faire retard organisation', calendrier: 'date échéance semaine mois planning calendrier rendez', argent: 'argent facture encaisser payer doit impayé gagné chiffre affaires marge bénéfice dépense revenu résultat trésorerie comptable budget relance client', ventes: 'vente stripe commande paiement litige remboursement panier', code: 'code github commit bug test déploiement version technique', fiches: 'amazon marge asin fournisseur réassort chantier produit stock fonction environnement base service avancement', contacts: 'contact client fournisseur', acces: 'accès mot passe clé', notes: 'note idée' }
/** Le sujet reconnu dans la question force la partie utile */
const PART: Partial<Record<Topic, Part[]>> = { du: ['argent'], payer: ['argent'], relance: ['argent', 'calendrier'], argent: ['argent', 'ventes'], ventes: ['ventes'], amazon: ['fiches'], stock: ['fiches'], chantier: ['fiches'], bugs: ['fiches'], reseaux: ['fiches'], code: ['code'], site: ['alertes'], attention: ['alertes'], taches: ['taches'], dates: ['calendrier'], societe: ['societe'], plan: ['alertes', 'calendrier'], contact: ['contacts'] }
const BASE: Record<Part, number> = { alertes: 5, taches: 4, argent: 3, calendrier: 3, ventes: 2, fiches: 2, code: 2, societe: 1, notes: 1, contacts: 1, liens: 0, acces: 0 }

export type Context = { /** projets cités, ou gardés de la conversation */ named: string[]; text: string; parts: string[]; left: string[]; tokens: number; projects: string[] }
export function fiches(ag: Agent, d: Data, q: string, now: string, stick: string[] = []): Context {
  // Un projet en pause reste lisible s'il est cité ; sans nouveau nom, la conversation garde ses projets
  const may = d.projects.filter(p => !ag.projects?.length || ag.projects.includes(p.id)), cited = namedProjects(q, may), named = cited.length ? cited : may.filter(p => stick.includes(p.id)), all = may.filter(p => p.status !== 'pause' || named.includes(p)), loose: Project = { id: '', name: 'Sans projet', status: 'actif', color: '', createdAt: '' }, main = named.length ? named : ag.projects?.length ? all : [...all, loose], w = words(q), force = new Set(topicsOf(q).slice(0, 2).flatMap(t => PART[t] ?? []))
  const pool = main.flatMap(p => sections(p, d, now).filter(s => ag.reads.includes(s.key)).map(s => ({ p, s, text: print(s), score: (force.has(s.key) ? 20 : 0) + BASE[s.key] + 4 * near(w, HINT[s.key]) + Math.min(6, 2 * near(w, s.lines.join(' '))) }))).sort((a, b) => b.score - a.score)
  const share = Math.max(300, ag.budget * (main.length > 1 ? .3 : .5))
  let left = Math.max(400, ag.budget) - main.reduce((n, p) => n + tokens(headOf(p)), 0)
  const kept = new Set<(typeof pool)[number]>(), out: string[] = []
  for (const x of pool) {
    const t = tokens(x.text)
    // Une liste de 200 tâches ne doit pas chasser les factures des autres projets
    if (t <= left && (t <= share || force.has(x.s.key))) { kept.add(x); left -= t; continue }
    // Une partie trop longue est coupée à la ligne, jamais au milieu
    const lines: string[] = []; let room = Math.min(left, force.has(x.s.key) ? left : share) - tokens(`## ${x.s.title}\n- …`)
    for (const l of x.s.lines) { const n = tokens(`- ${l}\n`); if (n > room) break; lines.push(l); room -= n }
    if (lines.length >= 2) { x.text = print({ ...x.s, lines: [...lines, `… ${x.s.lines.length - lines.length} lignes non lues`] }); kept.add(x); left -= tokens(x.text) } else out.push(`${x.p.name} : ${x.s.title}`)
  }
  // Ordre fixe à l'envoi : un texte identique d'une question à l'autre est relu depuis le cache
  const text = [...main.map(p => [headOf(p), ...pool.filter(x => x.p === p && kept.has(x)).sort((a, b) => a.s.key.localeCompare(b.s.key)).map(x => x.text)].join('\n\n')), ...(named.length && named.length < all.length ? [`Autres projets : ${all.filter(p => !named.includes(p)).map(p => p.name).join(', ')}.`] : []), ...(out.length ? [`Non joint faute de place : ${out.join(' ; ')}.`] : [])].join('\n\n')
  return { named: named.map(p => p.id), text, parts: pool.filter(x => kept.has(x)).map(x => `${x.p.name} : ${x.s.title}`), left: out, tokens: tokens(text), projects: main.map(p => p.id) }
}

/** Souvenirs utiles à la question : épinglés d'abord, puis les plus proches, dans la limite donnée */
export function recall(ag: Agent, l: Memory[], q: string, projects: string[], room = 800): Memory[] {
  if (!ag.memory) return []
  const w = words(q), ok = l.filter(m => (!m.agentId || m.agentId === ag.id) && (!m.projectId || projects.includes(m.projectId)))
  const s = ok.map(m => ({ m, s: (m.pin ? 100 : 0) + (m.kind === 'regle' ? 3 : 0) + (m.agentId ? 2 : 0) + (m.projectId ? 1 : 0) + 4 * near(w, m.text) })).filter(x => x.s > 1).sort((a, b) => b.s - a.s || b.m.createdAt.localeCompare(a.m.createdAt))
  const out: Memory[] = []; let left = room
  for (const x of s) { const t = tokens(x.m.text) + 2; if (t <= left) { out.push(x.m); left -= t } }
  return out.sort((a, b) => a.id.localeCompare(b.id))
}
/** Savoir-faire à joindre : ceux demandés, sinon les deux plus proches de la question */
export function pickSkills(ag: Agent, l: Skill[], q: string, forced: string[] = []): Skill[] {
  const mine = l.filter(s => !s.off && (!ag.skills || ag.skills.includes(s.id))), must = mine.filter(s => forced.includes(s.id))
  if (must.length) return must
  const w = words(q)
  return mine.map(s => ({ s, n: 2 * near(w, s.name) + near(w, s.when) })).filter(x => x.n >= 2).sort((a, b) => b.n - a.n).slice(0, 2).map(x => x.s)
}
export const findProject = (name: string, l: Project[]) => (l.find(p => fold(p.name) === fold(name.trim())) ?? (x => x.length === 1 ? x[0] : undefined)(namedProjects(name, l)))?.id

/** Un extrait retrouvé dans un dossier, avec la page où l'ouvrir */
export type Found = { title: string; text: string; page: string; at?: string }
/** Tout le contenu d'un projet, découpé en extraits. Jamais de secret, ni d'e-mail ou de téléphone de contact. */
function passages(p: Project, d: Data): Found[] {
  const mine = <T extends { projectId?: string }>(r: T[]) => r.filter(x => x.projectId === p.id), eur = (c: number) => `${(c / 100).toFixed(2).replace('.', ',')} €`, out: Found[] = [], add = (title: string, page: string, bits: (string | number | false | null | undefined)[], at?: string) => out.push({ title, page, text: redact(bits.filter(Boolean).join('. ')), at })
  // Une note longue est coupée par paragraphes pour ne joindre que le bon passage
  const long = (title: string, body: string, at?: string) => { let buf = ''; const flush = () => { if (buf.trim()) add(title, 'notes', [buf.trim()], at); buf = '' }; for (const l of body.split(/\n+/)) { if (buf.length + l.length > 700) flush(); for (let i = 0; i < l.length; i += 700) { if (buf) buf += '\n'; buf += l.slice(i, i + 700); if (buf.length > 700) flush() } } flush() }
  if (p.notes) long('Mémo du projet', p.notes)
  mine(d.notes).forEach(n => long(n.title || 'Note sans titre', n.body, n.updatedAt))
  mine(d.tasks).forEach(t => add(`Tâche : ${t.title}`, 'taches', [t.done ? `terminée${t.doneAt ? ` le ${t.doneAt.slice(0, 10)}` : ''}` : t.wait !== undefined ? `en attente${t.wait ? ` de ${t.wait}` : ''}` : t.doing ? 'en cours' : 'à faire', t.due && `pour le ${t.due}`, t.high && 'prioritaire', t.note, t.steps?.length && `étapes : ${t.steps.map(s => `${s.t}${s.ok ? ' (fait)' : ''}`).join(', ')}`], t.doneAt ?? t.createdAt))
  mine(d.deadlines).forEach(x => add(`Échéance : ${x.title}`, 'calendrier', [x.date, x.category, x.done && 'faite', x.amount && eur(x.amount)], x.date))
  mine(d.money).forEach(m => add(`${m.open ? 'Facture en attente' : m.kind === 'income' ? 'Revenu' : 'Dépense'} : ${m.label}`, 'argent', [eur(m.amount), `du ${m.date}`, m.due && `${m.kind === 'income' ? 'à recevoir' : 'à payer'} avant le ${m.due}`, m.who, m.ref, m.repeat !== 'none' && 'se répète', m.chased && `relancée le ${m.chased}`], m.date))
  mine(d.items).filter(i => i.type !== 'commande' && i.type !== 'flux' && i.state !== 'ignore').forEach(i => add(`${{ bug: 'Bug', offre: 'Produit Amazon', achat: 'Achat fournisseur', chantier: 'Chantier', produit: 'Produit', fonction: 'Fonction', env: 'Environnement', base: 'Base de données', service: 'Service', commande: '', reseau: 'Réseau social', post: 'Publication', rdv: 'Rendez-vous', piece: 'Devis ou facture', materiel: 'Matériel', flux: '', evenement: 'Événement' }[i.type]} : ${i.title}`, { bug: 'bugs', offre: 'amazon', achat: 'amazon', chantier: 'chantiers', produit: 'produits', fonction: 'feuille', env: 'infra', base: 'infra', service: 'infra', reseau: 'reseaux', post: 'reseaux', commande: 'code', rdv: 'calendrier', piece: 'devis', materiel: 'materiel', flux: 'calendrier', evenement: 'calendrier' }[i.type], [STATES[i.type][i.state]?.toLowerCase(), i.client && `${i.type === 'offre' || i.type === 'achat' ? 'fournisseur' : 'client'} ${i.client}`, i.place, i.amount && eur(i.amount), i.progress !== undefined && `${i.progress} %`, i.start && `début ${i.start}`, i.end && `fin ${i.end}`, i.price && `prix ${eur(i.price)}`, i.cost && `coût ${eur(i.cost)}`, i.stock !== undefined && `stock ${i.stock}`, i.asin && `ASIN ${i.asin}`, i.sku && `référence ${i.sku}`, i.sold !== undefined && `${i.sold} vendus en 30 jours`, i.way && `${i.way} en route`, i.type === 'offre' && unit(i)?.known && `gain net ${eur(unit(i)!.net)} par unité`, i.net && NETS[i.net]?.[0], i.handle && `compte ${i.handle}`, i.fans !== undefined && `${i.fans} abonnés`, i.last && `dernière publication le ${i.last}`, i.qty && `${i.qty} unités`, i.level && `gravité ${i.level}`, i.type === 'bug' && i.body?.slice(-600), i.engine, i.category, i.version, i.backup && `sauvegardé le ${i.backup}`, i.note]))
  mine(d.docs).forEach(x => add(`Document : ${x.title}`, 'fichiers', [x.category], x.createdAt))
  mine(d.contacts).forEach(c => add(`Contact : ${c.name}`, 'contacts', [c.role]))
  const co = d.companies.find(c => c.id === p.companyId); if (co) add(`Société : ${co.name}`, 'societe', [co.legal, co.siren && `SIREN ${co.siren}`, co.siret && `SIRET ${co.siret}`, co.tva && `TVA ${co.tva}`, co.rcs, co.capital && `capital ${co.capital}`, co.address, co.manager && `dirigeant ${co.manager}`, co.naf, co.kbisDate && `Kbis du ${co.kbisDate}`, co.note])
  const g = d.sync.find(x => x.id === 'gh-' + p.id)?.github
  g?.commits.forEach(c => add(`Commit : ${c.msg}`, 'code', [c.by, c.sha, c.at.slice(0, 10)], c.at)); g?.issues?.forEach(c => add(`Problème #${c.n} : ${c.title}`, 'code', [c.by, c.at.slice(0, 10)], c.at)); g?.pulls?.forEach(c => add(`Demande #${c.n} : ${c.title}`, 'code', [c.by, c.at.slice(0, 10)], c.at))
  d.sync.find(x => x.id === 'st-' + p.id)?.sales?.recent.forEach(x => add(`Paiement : ${x.what}`, 'ventes', [eur(x.amount), x.status, x.refunded > 0 && `remboursé ${eur(x.refunded)}`, x.at.slice(0, 10)], x.at))
  d.journal.filter(j => j.projectId === p.id).forEach(j => add('Historique', 'journal', [j.text, j.at.slice(0, 10)], j.at))
  return out
}
/** Cherche dans le dossier : les mots rares comptent plus que les mots courants (BM25) */
export function lookup(p: Project, d: Data, q: string, max = 12, room = 1800): Found[] {
  const w = words(q); if (!w.length) return []
  const l = passages(p, d).map(x => ({ x, t: fold(`${x.title} ${x.text}`).split(/[^a-z0-9]+/).filter(Boolean).map(k => k.slice(0, 6)), head: new Set(words(x.title)) })), avg = l.reduce((n, x) => n + x.t.length, 0) / (l.length || 1) || 1
  const idf = new Map(w.map(k => { const n = l.filter(x => x.t.includes(k)).length; return [k, Math.log(1 + (l.length - n + .5) / (n + .5))] }))
  const hit = l.map(({ x, t, head }) => ({ x, s: w.reduce((s, k) => { const f = t.filter(y => y === k).length; return s + (f ? idf.get(k)! * f * 2.2 / (f + 1.2 * (.25 + .75 * t.length / avg)) * (head.has(k) ? 1.6 : 1) : 0) }, 0) })).filter(h => h.s > 0).sort((a, b) => b.s - a.s || (b.x.at ?? '').localeCompare(a.x.at ?? ''))
  const out: Found[] = []; let left = room
  for (const h of hit.slice(0, max * 2)) { const t = tokens(h.x.title + h.x.text) + 4; if (t > left || out.length >= max || h.s < hit[0].s * .15) continue; out.push(h.x); left -= t }
  return out
}
/** Cherche dans tous les dossiers, ou dans un seul ; les pages sont des adresses complètes */
export const lookupAll = (d: Data, q: string, pid?: string): Found[] => d.projects.filter(p => pid ? p.id === pid : true).flatMap(p => lookup(p, d, q, 4).map((x, i) => ({ ...x, i, title: pid ? x.title : `${p.name}, ${x.title}`, page: `projet/${p.id}/${x.page}` }))).sort((a, b) => a.i - b.i).map(({ i: _, ...x }) => x)
export const foundText = (l: Found[]) => l.map(x => `- ${x.title}${x.text ? ` : ${x.text}` : ''}`).join('\n')

/** Nature d'un souvenir, d'après sa phrase */
export const memoryKind = (t: string): Memory['kind'] => { const s = ` ${fold(t)} `; return /\b(toujours|jamais|ne pas|il faut|doit|doivent|interdit|obligatoire)\b/.test(s) || /^ (ne|toujours|jamais) /.test(s) ? 'regle' : /\b(prefere|aime|deteste|plutot|souhaite)\b/.test(s) ? 'preference' : /\b(decide|choisi|retenu|arrete|valide)e?s?\b/.test(s) ? 'decision' : 'fait' }
const bag = (t: string) => new Set(fold(t).split(/[^a-z0-9]+/).filter(w => w.length > 2)), NOT = /\b(ne|pas|jamais|sans|aucun|aucune)\b/, figures = (t: string) => (t.match(/\d+/g) ?? []).join()
/** Le souvenir qui dit déjà la même chose. Une négation ou un chiffre différent change tout : ce n'est pas un doublon. */
export function alike(t: string, l: Memory[]): Memory | undefined { const a = bag(t); return l.find(m => { const b = bag(m.text), both = [...a].filter(w => b.has(w)).length; return a.size > 0 && both / Math.max(a.size, b.size) >= .8 && NOT.test(fold(t)) === NOT.test(fold(m.text)) && figures(t) === figures(m.text) }) }
/** Doublons à retirer : on garde l'épinglé, sinon le plus récent */
export function twins(l: Memory[]): Memory[] { const keep: Memory[] = []; return [...l].sort((a, b) => +!!b.pin - +!!a.pin || b.createdAt.localeCompare(a.createdAt)).filter(m => { if (alike(m.text, keep.filter(k => k.projectId === m.projectId && k.agentId === m.agentId))) return true; keep.push(m); return false }) }
