import { addDays } from './logic.ts'
import { kindOfNaf, niceName, toCompany, type Found } from './company.ts'
import { fold } from './quick.ts'
import { COLORS, START, type Coll, type Data, type Kind } from '../types.ts'

export type Plan = { name: string; kind: Kind; url?: string; repo?: string; /** projet déjà ouvert à relier, au lieu d'en créer un */ into?: string; boss?: boolean; start?: boolean; capital?: string; rcs?: string }
type Made = { c: Coll; item: any } | { c: Coll; id: string; part: any }
/** Fiche société, dossier, dirigeant et premières tâches, en un seul geste annulable */
export function dossierOf(f: Found, p: Plan, d: Data, newId: () => string, at: string): { list: Made[]; projectId?: string; companyId: string } {
  const old = d.companies.find(c => c.siren === f.siren), companyId = old?.id ?? newId(), list: Made[] = [], now = at.slice(0, 10)
  if (!old) list.push({ c: 'companies', item: { ...toCompany({ ...f, name: f.name || p.name }, companyId, at), ...(p.capital && { capital: p.capital }), ...(p.rcs && { rcs: p.rcs }) } })
  let projectId = p.into; const kind = p.kind
  if (p.into) list.push({ c: 'projects', id: p.into, part: { companyId } })
  else if (p.name.trim()) {
    projectId = newId(); list.push({ c: 'projects', item: { id: projectId, name: p.name.trim(), description: f.activity, kind, status: 'encours', companyId, url: p.url, color: COLORS[d.projects.length % COLORS.length], links: [{ label: 'Fiche publique', url: 'https://annuaire-entreprises.data.gouv.fr/entreprise/' + f.siren }, { label: 'Pappers', url: 'https://www.pappers.fr/recherche?q=' + f.siren }], createdAt: at } })
    if (p.start) { START[kind].forEach(title => list.push({ c: 'tasks', item: { id: newId(), title, projectId, done: false, createdAt: at } })); list.push({ c: 'tasks', item: { id: newId(), title: 'Télécharger un Kbis récent et le ranger dans Documents', projectId, due: addDays(now, 7), done: false, createdAt: at } }) }
  }
  if (p.boss && f.manager && !d.contacts.some(c => fold(c.name) === fold(f.manager!))) list.push({ c: 'contacts', item: { id: newId(), name: f.manager, org: f.name || p.name, role: 'Dirigeant', address: f.address, siren: f.siren, projectId, createdAt: at } })
  return { list, projectId, companyId }
}
export const planOf = (f: Found): Plan => ({ name: niceName(f.name), kind: kindOfNaf(f.naf), boss: !!f.manager && fold(f.manager) !== fold(f.name), start: true })
