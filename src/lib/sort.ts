import type { Doc, Project } from '../types.ts'
import type { Hit } from './drive.ts'
import { fold } from './quick.ts'
import { namedProjects } from './answer.ts'

/** Range d'après le nom du fichier ; tu peux toujours le déplacer */
export const guessDir = (name: string) => { const f = fold(name); return /kbis/.test(f) ? 'Kbis' : /assur|decennale|attestation/.test(f) ? 'Assurance' : /facture|invoice|recu\b|avoir\b/.test(f) ? 'Facture' : /contrat|marche|devis|bail|avenant/.test(f) ? 'Contrat' : /statuts|cgv|mentions|juridique|rgpd/.test(f) ? 'Juridique' : /\.(png|jpe?g|webp|svg|gif|heic|ai|psd)$|logo|photo/.test(f) ? 'Logo et images' : 'À ranger' }
const LOOSE = ['À ranger', 'Drive', 'Autre', '']
export type Move = { doc: Doc; projectId?: string; category: string; why: string }
/** Propose une place aux documents sans projet ou sans dossier. Ce qui est déjà rangé ne bouge pas. */
export function sortPlan(docs: Doc[], projects: Project[]): Move[] {
  const known = new Set(projects.map(p => p.id)); return docs.flatMap(d => {
    const noP = !known.has(d.projectId ?? ''), hit = noP ? namedProjects(d.title.replace(/[_\-.]+/g, ' '), projects) : [], p = noP ? hit.length === 1 ? hit[0] : undefined : projects.find(x => x.id === d.projectId), g = LOOSE.includes(d.category) ? guessDir(d.title) : d.category, category = g === 'À ranger' ? d.category : g
    return p && noP || category !== d.category ? [{ doc: d, projectId: p?.id ?? d.projectId, category, why: [noP && p && p.name, category !== d.category && category].filter(Boolean).join(', ') }] : []
  })
}
export type Found = { h: Hit; path: string[] }
/** Le premier sous-dossier de Drive devient le dossier dans YAK, sinon le nom du fichier décide */
export const dirFor = (x: Found) => x.path[0]?.trim().slice(0, 60) || guessDir(x.h.name)
/** Dossiers proposés à la création, selon l'activité */
export const SUBS = (kind?: string) => kind === 'btp' ? ['Administratif', 'Appels d’offres', 'Contrat', 'Facture', 'Plans', 'Photos'] : ['Administratif', 'Contrat', 'Facture', 'Logo et images', 'À ranger']
/** Le dossier qui porte le nom du projet passe devant ceux qui le contiennent seulement */
export const rankFolders = (l: Hit[], name: string) => { const n = fold(name).replace(/[^a-z0-9]/g, ''), k = (h: Hit) => { const f = fold(h.name).replace(/[^a-z0-9]/g, ''); return f === n ? 0 : f.startsWith(n) ? 1 : 2 }; return [...l].sort((a, b) => k(a) - k(b) || (b.modifiedTime ?? '').localeCompare(a.modifiedTime ?? '')).slice(0, 4) }
