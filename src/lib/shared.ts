import type { Data, Shared, SharedType } from '../types.ts'
import { safeUrl } from './logic.ts'
import { fold } from './quick.ts'

export const STYPE: Record<SharedType, string> = { texte: 'Texte', email: 'E-mail', tel: 'Téléphone', lien: 'Lien', bandeau: 'Bandeau' }
export const slug = (s: string) => fold(s).replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40)
export const PRESETS: [string, SharedType, string][] = [['E-mail de contact', 'email', 'contact@…'], ['Téléphone', 'tel', '01 23 45 67 89'], ['Horaires', 'texte', 'Du lundi au vendredi, 9 h à 18 h'], ['Adresse', 'texte', ''], ['Raison sociale', 'texte', ''], ['Délai de livraison', 'texte', ''], ['Instagram', 'lien', 'https://www.instagram.com/…'], ['Bandeau d’information', 'bandeau', 'Fermeture du 24 au 31 décembre']]
export const reaches = (s: Shared, pid: string) => !s.projects || s.projects.includes(pid)
/** Ce que le site d'un projet recevra : textes simples et liens vérifiés, rien d'autre */
export function payload(d: Data, pid: string) {
  const out: { v: 1; items: Record<string, { type: SharedType; value: string; url?: string; from?: string; to?: string }> } = { v: 1, items: {} }
  for (const s of [...d.shared].sort((a, b) => a.key.localeCompare(b.key))) { if (!reaches(s, pid) || !s.value.trim()) continue; const url = s.type === 'lien' ? safeUrl(s.value) : s.url ? safeUrl(s.url) : undefined; if (s.type === 'lien' && !url) continue; out.items[s.key] = { type: s.type, value: s.value.trim(), ...(url && { url }), ...(s.from && { from: s.from }), ...(s.to && { to: s.to }) } }
  return JSON.stringify(out)
}
export const snippet = (origin: string, base: string, pid: string, key?: string, owner?: string) => `<script src="${origin}/diffusion.js" data-base="${base}"${key ? ` data-cle="${key}"` : ''} data-projet="${pid}"${owner ? ` data-proprio="${owner}"` : ''} defer></script>`
export const spot = (s: Shared) => s.type === 'bandeau' ? 'S’affiche tout seul en haut du site' : s.type === 'texte' ? `<span data-yak="${s.key}"></span>` : `<a data-yak="${s.key}"></a>`
