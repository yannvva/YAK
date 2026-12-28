import type { Data, Page, Project } from '../types.ts'
import { COLLS } from '../types.ts'
import { addDays } from './logic.ts'

export type Role = 'superadmin' | 'utilisateur' | 'invite'
export type Right = 'lecture' | 'modification'
export type Rub = 'taches' | 'notes' | 'documents' | 'contacts' | 'argent' | 'chantiers' | 'produits' | 'amazon' | 'suivi' | 'reseaux' | 'site'
/** modules et maxProjects absents = sans limite */
export type Member = { id: string; email: string; name: string; role: Role; active: boolean; modules?: string[]; maxProjects?: number; createdAt?: string; seenAt?: string; projects?: number; rows?: number; shares?: number; /** invité, pas encore inscrit */ pending?: boolean }
export type Share = { id: string; ownerId: string; ownerName: string; ownerEmail: string; projectId: string; projectName: string; email: string; memberId?: string; memberName?: string; right: Right; parts: Rub[]; until?: string; state: 'attente' | 'accepte' | 'refuse'; createdAt: string }
export type AdminLog = { id: string; who: string; what: string; target?: string; at: string }
/** Changement fait par quelqu'un d'autre dans un de mes dossiers */
export type Activity = { who: string; coll: string; title: string; at: string }
export type TeamState = { me: Member; shares: Share[] }
export type UserSettings = { name: string; role: Role; active: boolean; modules?: string[]; maxProjects?: number }
export interface Team {
  subscribe(next: (s: TeamState) => void): () => void
  share(x: { projectId: string; email: string; right: Right; parts: Rub[]; until?: string }): Promise<void>
  setShare(id: string, x: { right: Right; parts: Rub[]; until?: string }): Promise<void>
  unshare(id: string): Promise<void>
  answer(id: string, yes: boolean): Promise<void>
  rename(name: string): Promise<void>
  /** Derniers changements des autres dans un de mes dossiers */
  activity(projectId: string): Promise<Activity[]>
  /** Réservé au superadmin */
  users(): Promise<Member[]>
  invite(x: { email: string; name: string; role: 'utilisateur' | 'invite'; modules?: string[]; maxProjects?: number }): Promise<void>
  cancelInvite(email: string): Promise<void>
  setUser(id: string, x: UserSettings): Promise<void>
  log(): Promise<AdminLog[]>
  signup(mode?: 'invitation' | 'ouverte'): Promise<'invitation' | 'ouverte'>
}
export const ROLES: Record<Role, [string, string]> = { superadmin: ['Superadmin', 'Gère les comptes et les règles'], utilisateur: ['Utilisateur', 'A ses propres projets et peut les partager'], invite: ['Invité', 'Voit seulement ce qu’on partage avec lui'] }
export const RIGHTS: Record<Right, [string, string]> = { lecture: ['Lecture', 'Voit, sans rien changer'], modification: ['Modification', 'Ajoute et modifie, n’efface que ce qu’il a ajouté'] }
export const RUBS: Record<Rub, { label: string; does: string; pages: Page[] }> = {
  taches: { label: 'Tâches et calendrier', does: 'Tâches, échéances, rendez-vous', pages: ['taches', 'calendrier'] }, notes: { label: 'Notes', does: 'Pas le mémo du projet', pages: ['notes'] }, documents: { label: 'Documents', does: 'Liens et fichiers', pages: ['fichiers'] },
  chantiers: { label: 'Chantiers et matériel', does: 'Montants, avancement, matériel', pages: ['chantiers', 'materiel'] }, produits: { label: 'Produits', does: 'Prix, coûts et stocks', pages: ['produits'] }, amazon: { label: 'Amazon', does: 'Marges, stocks et achats', pages: ['amazon'] }, suivi: { label: 'Bugs et feuille de route', does: 'Bugs, fonctions à venir', pages: ['bugs', 'feuille'] },
  reseaux: { label: 'Réseaux sociaux', does: 'Suivi et publications, jamais les mots de passe', pages: ['reseaux'] }, site: { label: 'Surveillance du site', does: 'État et incidents', pages: ['site'] }, contacts: { label: 'Contacts', does: 'Noms, e-mails, téléphones', pages: ['contacts'] }, argent: { label: 'Argent', does: 'Devis, factures, dépenses', pages: ['argent', 'devis'] },
}
/** Rubrique d'une fiche ; undefined : jamais partagée. Même règle que « rubrique » dans supabase/schema.sql. */
export function rubOf(coll: string, x: { type?: string }): Rub | undefined {
  if (coll === 'items') return ({ chantier: 'chantiers', produit: 'produits', offre: 'amazon', achat: 'amazon', bug: 'suivi', fonction: 'suivi', reseau: 'reseaux', post: 'reseaux', rdv: 'taches', piece: 'argent', materiel: 'chantiers' } as Record<string, Rub>)[x.type ?? '']
  return ({ tasks: 'taches', deadlines: 'taches', comments: 'taches', notes: 'notes', docs: 'documents', contacts: 'contacts', money: 'argent', checks: 'site' } as Record<string, Rub>)[coll]
}
/** Rubriques utiles pour un projet, sans l'argent ni les contacts, à cocher soi-même */
export const suggested = (p: Project): Rub[] => ['taches', 'documents', 'notes', ...(p.kind === 'btp' ? ['chantiers'] : p.kind === 'boutique' ? ['produits', 'suivi'] : p.kind === 'amazon' ? ['amazon'] : p.kind === 'autre' ? [] : ['suivi']) as Rub[]]
export const expired = (s: Share, now: string) => !!s.until && s.until < now
export const pagesFor = (parts: Rub[]): Page[] => ['apercu', ...(Object.keys(RUBS) as Rub[]).filter(r => parts.includes(r)).flatMap(r => RUBS[r].pages)]
/** Fiche du projet telle qu'un membre la reçoit */
export const lite = (p: Project, parts: Rub[]): Project => ({ id: p.id, name: p.name, color: p.color, kind: p.kind, status: p.status, url: p.url, description: p.description, logo: p.logo, ...(parts.includes('site') && { watch: p.watch }), by: 'toi', createdAt: p.createdAt } as Project)
/** Aperçu : tout ce que verrait un membre sur ce seul projet */
export function asMember(d: Data, pid: string, parts: Rub[]): Data {
  const out = Object.fromEntries(COLLS.map(c => [c, []])) as unknown as Data, p = d.projects.find(x => x.id === pid); if (!p) return out
  for (const c of COLLS) (out as any)[c] = (d[c] as any[]).filter(x => { const r = rubOf(c, x); return !!r && parts.includes(r) && (c === 'checks' ? x.id : x.projectId) === pid }); out.projects = [lite(p, parts)]; return out
}
/** Sans les dossiers reçus : pour les chiffres, la sauvegarde et ce qui part à une IA */
export function ownOnly(d: Data, theirs: Set<string>): Data {
  if (!theirs.size) return d
  return Object.fromEntries(COLLS.map(c => [c, (d[c] as any[]).filter(x => !theirs.has(c === 'projects' || c === 'checks' ? x.id : x.projectId ?? ''))])) as unknown as Data
}
/** Qui peut être chargé d'une tâche de ce dossier */
export function peopleOf(t: TeamState | null, pid?: string): { id: string; name: string }[] {
  if (!t) return []; const me = { id: t.me.id, name: t.me.name || t.me.email }, l = t.shares.filter(s => s.projectId === pid && s.state === 'accepte'), got = l.find(s => s.ownerId !== t.me.id)
  return got ? [me, { id: got.ownerId, name: got.ownerName }] : [me, ...l.filter(s => s.memberId && s.parts.includes('taches')).map(s => ({ id: s.memberId!, name: s.memberName || s.email }))]
}
export const emailOk = (s: string) => /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(s.trim())
export const inviteText = (o: { from: string; project: string; right: Right; parts: Rub[]; until?: string; url: string }) => ({ subject: `${o.from || 'Un collègue'} partage « ${o.project} » avec toi sur YAK`, text: `Bonjour,\n\nJe t’ai ouvert le dossier « ${o.project} » dans YAK, ${o.right === 'lecture' ? 'en lecture' : 'en modification'}.\nTu y trouveras : ${o.parts.map(r => RUBS[r].label.toLowerCase()).join(', ')}.${o.until ? `\nL’accès s’arrête le ${o.until.split('-').reverse().join('/')}.` : ''}\n\nPour l’ouvrir : ${o.url}\nCrée ton compte avec l’adresse qui a reçu ce message, puis accepte le partage.\n\n${o.from}` })

/** Équipe inventée pour la démonstration. Tout reste dans le navigateur. */
export function demoTeam(now: string, onAccept: (yes: boolean, s: Share) => void): Team {
  const at = (n: number) => addDays(now, n) + 'T09:00:00.000Z'
  const me: Member = { id: 'moi', email: 'superadmin@example.com', name: 'Toi', role: 'superadmin', active: true, createdAt: at(-120), seenAt: at(0), projects: 5, rows: 118, shares: 3 }
  let users: Member[] = [me, { id: 'u2', email: 'claire@example.com', name: 'Claire Exemple', role: 'utilisateur', active: true, maxProjects: 10, createdAt: at(-60), seenAt: at(-1), projects: 3, rows: 64, shares: 2 }, { id: 'u3', email: 'karim@example.com', name: 'Karim Exemple', role: 'invite', active: true, createdAt: at(-20), seenAt: at(-6), projects: 0, rows: 0, shares: 1 }, { id: 'u4', email: 'nouveau@example.com', name: 'Compte à valider', role: 'invite', active: false, createdAt: at(-1), projects: 0, rows: 0, shares: 1 }, { id: 'nina@example.com', email: 'nina@example.com', name: 'Nina Exemple', role: 'utilisateur', active: false, pending: true, createdAt: at(-2) }]
  const mine = { ownerId: 'moi', ownerName: 'Toi', ownerEmail: me.email }
  let shares: Share[] = [{ id: 's1', ...mine, projectId: 'dcr', projectName: 'DCR', email: 'karim@example.com', memberId: 'u3', memberName: 'Karim Exemple', right: 'modification', parts: ['taches', 'chantiers', 'documents'], until: addDays(now, 45), state: 'accepte', createdAt: at(-20) }, { id: 's2', ...mine, projectId: 'bearpop', projectName: 'BearPop', email: 'claire@example.com', memberId: 'u2', memberName: 'Claire Exemple', right: 'lecture', parts: ['taches', 'produits'], state: 'attente', createdAt: at(-1) },
    { id: 's3', ownerId: 'u2', ownerName: 'Claire Exemple', ownerEmail: 'claire@example.com', projectId: 'atelier-exemple', projectName: 'Atelier exemple', email: me.email, memberId: 'moi', memberName: 'Toi', right: 'modification', parts: ['taches', 'notes', 'chantiers'], state: 'attente', createdAt: at(0) }]
  let mode: 'invitation' | 'ouverte' = 'invitation', logs: AdminLog[] = [{ id: 'l1', who: 'Toi', what: 'Invitation (utilisateur)', target: 'nina@example.com', at: at(-2) }, { id: 'l2', who: 'Toi', what: 'Réglages modifiés', target: 'claire@example.com', at: at(-10) }]
  const subs = new Set<(s: TeamState) => void>(), tell = () => subs.forEach(f => f({ me: { ...users[0] }, shares: [...shares] })), note = (what: string, target?: string) => { logs = [{ id: 'l' + Date.now() + logs.length, who: users[0].name, what, target, at: new Date().toISOString() }, ...logs] }
  return {
    subscribe(f) { subs.add(f); f({ me: users[0], shares }); return () => { subs.delete(f) } },
    async share(x) { const email = x.email.trim().toLowerCase(); if (email === me.email) throw new Error('Tu ne peux pas partager un dossier avec toi-même'); if (shares.some(s => s.ownerId === 'moi' && s.projectId === x.projectId && s.email === email)) throw new Error('Ce dossier est déjà partagé avec cette adresse'); const u = users.find(y => y.email === email && !y.pending); shares = [{ id: 's' + Date.now(), ...mine, projectName: '', ...x, email, memberId: u?.id, memberName: u?.name, state: 'attente', createdAt: new Date().toISOString() }, ...shares]; tell() },
    async setShare(id, x) { shares = shares.map(s => s.id === id ? { ...s, ...x, until: x.until } : s); tell() }, async unshare(id) { const s = shares.find(x => x.id === id); shares = shares.filter(x => x.id !== id); if (s?.memberId === 'moi') onAccept(false, s); tell() },
    async answer(id, yes) { shares = shares.map(s => s.id === id ? { ...s, state: yes ? 'accepte' : 'refuse' } : s); const s = shares.find(x => x.id === id)!; onAccept(yes, s); tell() }, async rename(name) { users[0] = { ...users[0], name }; tell() },
    async users() { return [...users] }, async invite(x) { const email = x.email.trim().toLowerCase(); if (users.some(u => u.email === email && !u.pending)) throw new Error('Cette personne a déjà un compte'); users = [...users.filter(u => u.email !== email), { ...x, email, id: email, active: false, pending: true, createdAt: new Date().toISOString() }]; note(`Invitation (${x.role})`, email) },
    async cancelInvite(e) { users = users.filter(u => !(u.pending && u.email === e)); note('Invitation annulée', e) }, async setUser(id, x) { const v = users.find(u => u.id === id); if (v?.role === 'superadmin' && (x.role !== 'superadmin' || !x.active)) throw new Error('Il faut toujours un superadmin actif'); users = users.map(u => u.id === id ? { ...u, ...x } : u); note(v?.active && !x.active ? 'Compte suspendu' : !v?.active && x.active ? 'Compte activé' : 'Réglages modifiés', v?.email); tell() },
    async activity(pid) { return pid === 'dcr' ? [{ who: 'Karim Exemple', coll: 'items', title: 'Avancement du chantier', at: at(-1) }, { who: 'Karim Exemple', coll: 'tasks', title: 'Relevé de cotes', at: at(-2) }] : [] },
    async log() { return logs }, async signup(m) { if (m) { mode = m; note('Inscriptions : ' + m) } return mode },
  }
}
