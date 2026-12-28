import type { Company } from '../types.ts'

const LEGAL: Record<string, string> = { '1000': 'Entreprise individuelle', '5498': 'EURL', '5499': 'SARL', '5505': 'SA', '5599': 'SA', '5710': 'SAS', '5720': 'SASU', '6540': 'SCI', '9220': 'Association' }
export const cleanId = (s?: string) => (s ?? '').replace(/\D/g, '')
/** Contrôle de clé d'un SIREN (9 chiffres) ou d'un SIRET (14 chiffres) */
export function luhn(s: string) {
  if (!/^(\d{9}|\d{14})$/.test(s)) return false
  let t = 0
  for (let i = 0; i < s.length; i++) { let d = +s[s.length - 1 - i]; if (i % 2) { d *= 2; if (d > 9) d -= 9 } t += d }
  return t % 10 === 0 || (s.startsWith('356000000') && [...s].reduce((a, c) => a + +c, 0) % 5 === 0)
}
/** Numéro de TVA français calculé depuis le SIREN */
export const vat = (siren: string) => `FR${String((12 + 3 * (+siren % 97)) % 97).padStart(2, '0')}${siren}`
export type Found = Partial<Company> & { name: string; siren: string }
/** Annuaire public des entreprises (État), sans clé */
export async function findCompany(q: string, f: typeof fetch = fetch): Promise<Found[]> {
  let r: Response
  try { r = await f('https://recherche-entreprises.api.gouv.fr/search?' + new URLSearchParams({ q, per_page: '6' }), { signal: AbortSignal.timeout(12_000) }) } catch { throw new Error('L’annuaire des entreprises ne répond pas. Remplis la fiche à la main.') }
  if (r.status === 429) throw new Error('Trop de recherches d’affilée. Réessaie dans quelques secondes.')
  if (!r.ok) throw new Error('Recherche refusée. Écris au moins trois lettres ou un numéro SIREN.')
  return ((await r.json()).results ?? []).map((x: any) => { const d = x.dirigeants?.[0]; return {
    name: x.nom_raison_sociale || x.nom_complet, siren: x.siren, siret: x.siege?.siret || undefined, tva: vat(x.siren), legal: LEGAL[x.nature_juridique] , address: x.siege?.adresse || undefined, naf: x.activite_principale || undefined, created: x.date_creation || undefined, closed: x.etat_administratif === 'C' || undefined,
    manager: d ? d.denomination || [d.prenoms?.split(' ')[0], d.nom].filter(Boolean).join(' ') : undefined } })
}
