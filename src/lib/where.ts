import { ITEM_PAGE, type Coll, type ItemType, type Page } from '../types.ts'
import { PLACES } from './wise.ts'

const PAGE: Partial<Record<Coll, Page>> = { tasks: 'taches', deadlines: 'calendrier', money: 'argent', docs: 'fichiers', contacts: 'contacts', companies: 'societe', secrets: 'acces', mailboxes: 'contacts', notes: 'notes' }
/** Où se voit une fiche : dans son projet, sinon sur la page générale. Vide si on y est déjà. */
export function whereIs(c: Coll, x: { id: string; projectId?: string; type?: string }, now: string): string {
  if (c === 'projects') return now.startsWith('projet/' + x.id) ? '' : 'projet/' + x.id
  const type = c === 'items' ? x.type as ItemType : undefined; if (type === 'flux') return now.startsWith('flux') ? '' : 'flux/mes'; if (type === 'evenement') return now.startsWith('flux') ? '' : 'flux/evenements'
  const p = type ? ITEM_PAGE[type] : PAGE[c], all = p && PLACES.find(y => y[1] === p && y[0] && !y[0].includes('/'))?.[0]; if (!p) return ''
  if (all && now.split('/')[0] === all) return ''
  if (c === 'companies') return now.endsWith('/societe') ? '' : 'societes'
  return x.projectId ? now === `projet/${x.projectId}/${p}` ? '' : `projet/${x.projectId}/${p}` : all ?? ''
}
