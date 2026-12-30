import type { Act } from '../types.ts'
import { fold } from './quick.ts'

/** L'IA écrit « je crée le dossier » : l'action doit être là. Sinon la personne attend pour rien. */
const DO = '(?:lance|cree|vais creer|ajoute|vais ajouter|enregistre|planifie|programme|remplis|complete|mets a jour|supprime|range|prepare la creation|initialise|configure)'
export function promises(answer: string): boolean {
  const t = fold(answer).replace(/[’']/g, ' ').replace(/\s+/g, ' ')
  if (/ce que je (mets|cree|range) dans/.test(t)) return true
  return new RegExp(`(?<!que )(?<!si )(?<!ne )\\bje ${DO}\\b(?! pas\\b| rien\\b)`).test(t)
}
export const DO_IT = 'Ta réponse annonce une action, mais ta liste actions est vide : rien ne s’est fait. Renvoie la même réponse, avec dans actions chaque action annoncée, complète. Pour un nouveau dossier, utilise le type project avec son nom, son activité dans detail, et set « type=…; site=adresse ». Si aucune action n’est possible, corrige ta réponse et dis ce qui manque.'
export const NOTHING = '\n\n**Rien n’a été enregistré.** L’IA a annoncé une action sans la donner à YAK. Redis-moi ce que je dois créer, en une phrase.'
const SKIP = /^(a|au|avec|de|du|des|depuis|pour|sur|le|la|les|un|une|en|et|qui|que|client|nouveau|nouvelle)$/
/** « crée un dossier Plele à partir du site » : assez clair pour préparer la fiche sans l'IA */
export function projectAsk(asked: string, answer = ''): Act | null {
  const t = asked.replace(/\s+/g, ' ').trim(), m = /\b(?:cr[ée]{1,3}r?s?|ajoute[rs]?|ouvre|pr[ée]pare|fais|faire|initialise)\b(?:[\s-]+(?:moi|nous|un|le|mon|ce|nouveau|petit|tout))*\s+(?:dossier|projet)s?\s+(?:pour\s+|de\s+|sur\s+|appel[ée]{1,2}\s+|nomm[ée]{1,2}\s+)?[«"“]?\s*([\p{L}\d][\p{L}\d.-]{1,38})/iu.exec(t); if (!m) return null
  const word = m[1].replace(/\.$/, ''); if (SKIP.test(fold(word)) || /^projets?$|^dossiers?$/.test(fold(word))) return null
  const site = /^[\w-]+(\.[\w-]+)+$/.test(word) ? word : [...`${asked} ${answer}`.matchAll(/(?:https?:\/\/)?((?:[a-z\d-]+\.)+(?:fr|com|net|org|io|app|eu|shop|store|co|dev|be|ch))\b/gi)].map(x => x[1].toLowerCase().replace(/^www\./, '')).find(h => h.split('.')[0].replace(/-/g, '') === fold(word).replace(/[^a-z\d]/g, ''))
  const name = site === word ? word.split('.')[0] : word
  return { type: 'project', title: name[0].toUpperCase() + name.slice(1), detail: '', project: '', date: '', ...(site && { set: `type=site; site=https://${site.replace(/^www\./, '')}` }) }
}
