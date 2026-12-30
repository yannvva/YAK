import { PAGES, type Data, type Page } from '../types.ts'
import { alerts, unique, type Alert } from './alerts.ts'
import { PLACES } from './wise.ts'

/** Où aller en quittant une page : seulement là où quelque chose t'attend vraiment */
export type Next = { to: string; title: string; why: string; n: number; bad: boolean }
/** Pages générales qui se suivent dans le travail : elles passent devant */
const NEAR: Record<string, string[]> = {
  argent: ['devis', 'societes', 'documents'], devis: ['argent', 'contacts', 'societes'], mail: ['service', 'contacts', 'taches'], service: ['mail', 'argent'], contacts: ['mail', 'devis'], taches: ['calendrier', 'valider'], calendrier: ['taches', 'valider'], valider: ['taches', 'argent'],
  societes: ['documents', 'devis'], documents: ['societes', 'argent'], google: ['surveillance', 'reseaux'], surveillance: ['github', 'google'], github: ['surveillance', 'taches'], bases: ['surveillance', 'github'], reseaux: ['google', 'calendrier'], objectifs: ['revue', 'taches'], revue: ['objectifs', 'valider'], accueil: ['taches', 'argent'], diffusion: ['surveillance', 'reseaux'],
}
const GENERAL: Partial<Record<Page | 'modifier', string>> = { taches: 'taches', calendrier: 'calendrier', site: 'surveillance', acces: 'coffre', societe: 'societes', contacts: 'mail/suivi', reseaux: 'reseaux', fichiers: 'documents', code: 'github', base: 'bases', ventes: 'service' }
/** Pages sans suite : on y arrive pour elles-mêmes */
const ALONE = ['dashboard', 'vue', 'agents', 'reglages', 'connexions', 'coffre', 'ia', 'flux', 'equipe', 'historique', 'drive']
const inside = (route: string, to: string) => route === to || route.split('/')[0] !== 'projet' && route.split('/')[0] === to.split('/')[0]
export function nextOf(d: Data, now: string, route: string, extra: { todo?: number; mails?: number } = {}): Next[] {
  const [page, pid, sub] = route.split('/'), own = page === 'projet'; if (ALONE.includes(page) || own && sub === 'assistant') return []
  const box = new Map<string, Alert[]>(), route2 = (a: Alert) => own ? a.projectId === pid && a.page !== 'modifier' ? `projet/${pid}/${a.page}` : '' : a.page === 'argent' && a.event?.startsWith('f') ? 'argent/factures' : GENERAL[a.page] ?? (a.projectId && a.page !== 'modifier' ? `projet/${a.projectId}/${a.page}` : '')
  for (const a of unique(alerts(d, now))) { if (a.level === 'info') continue; const to = route2(a); if (to && !inside(route, to)) box.set(to, [...(box.get(to) ?? []), a]) }
  const out: Next[] = [...box].map(([to, l]) => { const s = [...l].sort((a, b) => +(b.level === 'urgent') - +(a.level === 'urgent')), [p, id, x] = to.split('/'), name = p === 'projet' ? own ? PAGES[x as Page] : `${PAGES[x as Page]}, ${d.projects.find(y => y.id === id)?.name ?? ''}` : (PLACES.find(y => y[0] === to) ?? PLACES.find(y => y[0] === p))?.[2] ?? to; return { to, title: name, n: l.length, why: s[0].text, bad: s[0].level === 'urgent' } })
  if (!own && extra.todo && page !== 'valider') out.push({ to: 'valider', title: 'À valider', n: extra.todo, why: extra.todo > 1 ? 'Des actions prêtes attendent ton accord' : 'Une action prête attend ton accord', bad: false })
  if (!own && extra.mails && page !== 'mail' && !box.has('mail/suivi')) out.push({ to: 'mail', title: 'Mail', n: extra.mails, why: extra.mails > 1 ? 'Des mails à traiter' : 'Un mail à traiter', bad: false })
  const near = NEAR[page] ?? [], rank = (x: Next) => (near.includes(x.to.split('/')[0]) ? 0 : 2) + (x.bad ? 0 : 1); return out.sort((a, b) => rank(a) - rank(b) || b.n - a.n || a.title.localeCompare(b.title)).slice(0, 3)
}
/** Adresses tapées ou anciennes : mieux vaut la bonne page que le Dashboard sans explication */
const ALIAS: Record<string, string> = { projets: 'accueil', projet: 'accueil', base: 'bases', bdd: 'bases', supabase: 'bases', firebase: 'bases', accueils: 'accueil', home: 'dashboard', tache: 'taches', agenda: 'calendrier', planning: 'calendrier', factures: 'argent/factures', facture: 'argent/factures', tresorerie: 'argent', finances: 'argent', mails: 'mail', contact: 'contacts', clients: 'contacts', sav: 'service', avis: 'service', societe: 'societes', document: 'documents', fichiers: 'documents', acces: 'coffre', cles: 'coffre', connexion: 'connexions', reglage: 'reglages', parametres: 'reglages', automatisations: 'flux', regles: 'valider/regles', objectif: 'objectifs', utilisateurs: 'equipe', site: 'surveillance', sites: 'surveillance', bugs: 'github', code: 'github' }
export const fixRoute = (r: string) => Object.hasOwn(ALIAS, r) ? ALIAS[r] : r
