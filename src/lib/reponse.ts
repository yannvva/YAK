import type { MailLine } from '../types.ts'
import { bare } from './triage.ts'
import { fold } from './quick.ts'
import { saysJoined } from './joint.ts'

/** Contrôle d'une réponse avant envoi : ce qui bloque, et ce qui mérite un regard. Aucun appel à une IA. */
export type Care = { stop: string[]; look: string[] }
const digits = (s: string) => s.replace(/\D/g, ''), sums = (s: string) => [...s.matchAll(/(\d{1,3}(?:[ \u00a0\u202f.]\d{3})+(?:,\d{1,2})?|\d+(?:[.,]\d{1,2})?)\s?(?:€|euros?\b|EUR\b)/gi)].map(m => Math.round(+m[1].replace(/[ \u00a0\u202f]|\.(?=\d{3})/g, '').replace(',', '.') * 100))
const PROMISE: [RegExp, string][] = [[/\b(je|nous) (vous |te )?(rembours|procede\w* au remboursement|avons rembourse)|\b(remboursement|avoir) (total|integral|partiel|de votre commande)|sera rembourse|serez rembourse/, 'un remboursement'], [/geste commercial|remise de|reduction de|code promo|vous offr|gratuitement/, 'une remise ou un geste commercial'], [/(je|nous) (reconnai\w+|assum\w+)|notre (faute|erreur|responsabilite)/, 'une faute reconnue'], [/j accepte|nous acceptons|je valide|nous validons|bon pour accord/, 'un accord']]
const MONTH = 'janvier|fevrier|mars|avril|mai|juin|juillet|aout|septembre|octobre|novembre|decembre'
const dates = (s: string) => [...fold(s).matchAll(new RegExp(`\\b(\\d{1,2})(?:er)? (${MONTH})\\b|\\b(\\d{1,2})/(\\d{1,2})(?:/\\d{2,4})?\\b`, 'g'))].map(m => ({ t: m[0], k: m[2] ? `${+m[1]}-${MONTH.split('|').indexOf(m[2]) + 1}` : `${+m[3]}-${+m[4]}` }))
/** t : ma réponse ; known : tout ce que YAK pouvait savoir (mail reçu, échanges passés, montants des dossiers) */
export function checkReply(t: string, known: string, o: { sums?: number[]; /** pièces jointes au message */ files?: number } = {}): Care {
  const stop: string[] = [], look: string[] = [], f = fold(t).replace(/[’']/g, ' ').replace(/\s+/g, ' '), kf = fold(known)
  const holes = [...new Set([...t.matchAll(/\[[^\]\n]{2,60}\]|\{\{?[^}\n]{2,40}\}?\}|X{3,}|…{2,}|_{3,}/g)].map(m => m[0]))]; if (holes.length) stop.push(`Il reste ${holes.length > 1 ? 'des passages' : 'un passage'} à compléter : ${holes.slice(0, 3).join(', ')}`)
  const ok = new Set([...sums(known), ...(o.sums ?? [])]), odd = [...new Set(sums(t))].filter(x => x && !ok.has(x)); if (odd.length) look.push(`Montant à vérifier : ${odd.map(x => (x / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })).join(', ')}. Il n’est ni dans le mail, ni dans tes dossiers.`)
  const seen = new Set(dates(known).map(x => x.k)), when = dates(t).filter(x => !seen.has(x.k)); if (when.length) look.push(`Date à vérifier : ${[...new Set(when.map(x => x.t))].join(', ')}. Tu t’engages sur ce jour.`)
  const kd = digits(known), num = [...new Set([...t.matchAll(/\b(?=[A-Z0-9-]*\d)[A-Z0-9][A-Z0-9-]{5,24}\b/g)].map(m => m[0]))].filter(x => digits(x).length > 3 && !kf.includes(fold(x)) && !kd.includes(digits(x))); if (num.length) look.push(`Numéro inconnu : ${num.slice(0, 2).join(', ')}`)
  const web = [...new Set([...t.matchAll(/https?:\/\/[^\s<>)]+|[^\s<>@]+@[^\s<>@]+\.[a-z]{2,}/gi)].map(m => m[0].replace(/[.,;]$/, '')))].filter(x => !known.toLowerCase().includes(x.toLowerCase())); if (web.length) look.push(`Adresse ou lien à vérifier : ${web.slice(0, 2).join(', ')}`)
  if (/\bFR\d{2}(?:\s?[A-Z0-9]{4}){5}/i.test(t)) look.push('Ta réponse contient un RIB. Vérifie qu’il est bien demandé, et par la bonne personne.')
  const eng = PROMISE.filter(x => x[0].test(f)).map(x => x[1]); if (eng.length) look.push(`Tu t’engages sur ${eng.join(' et ')}.`)
  if (!o.files && saysJoined(t)) look.push('Tu parles d’une pièce jointe, mais rien n’est joint.')
  if (/\b(vous|votre|vos)\b/.test(f) && /\b(tu|ton|tes|toi)\b/.test(f)) look.push('Tu passes du « vous » au « tu ».')
  return { stop, look }
}
/** Demande classique d'escroquerie : YAK n'y prépare pas de réponse tout seul */
export function trap(text: string, mass = false): string | null {
  const s = fold(text).replace(/[’']/g, ' ')
  if (/(nouveau|nouvelles?|chang\w+|modifi\w+|mis\w* a jour).{0,40}(rib|iban|coordonnees bancaires|compte bancaire)|(rib|iban|coordonnees bancaires).{0,40}(nouveau|chang\w+|modifi\w+)/.test(s)) return 'Ce mail annonce un changement de RIB. Appelle la personne à son numéro habituel avant de payer.'
  if (/(mot de passe|code (recu|sms|de verification|a six chiffres)|identifiants? de connexion).{0,60}(envo|communi|transmet|donn|repond)|(envo|communi|transmet|donn)\w*.{0,60}(mot de passe|code (recu|sms|de verification))/.test(s)) return 'Ce mail demande un mot de passe ou un code. Ne le donne jamais par mail.'
  // Une publicité pour des cartes cadeaux n'est pas une demande d'argent
  if (/bitcoin|crypto ?monnaie|western union|virement (urgent|immediat)/.test(s) && !mass || !mass && /cartes? cadeaux?/.test(s) && /(achet|procur|prendre|recuper|besoin|envoi|envoy|grat+|code)\w*.{0,80}cartes? cadeaux?|cartes? cadeaux?.{0,80}(achet|procur|envoi|envoy|code|photo|urgent|rembours)/.test(s)) return 'Demande de paiement inhabituelle. Vérifie de vive voix avant de répondre.'
  return null
}
/** L'adresse de réponse mène ailleurs que l'expéditeur affiché */
export const elsewhere = (from?: string, to?: string) => { const d = (x?: string) => x?.match(/@([^\s>]+)/)?.[1]?.toLowerCase().split('.').slice(-2).join('.') ?? ''; return !!d(from) && !!d(to) && d(from) !== d(to) }
const MUTE = /^(no-?_?reply|ne-?pas-?repondre|do-?not-?reply|noreply|notifications?|mailer|bounce|postmaster|mailer-daemon|automat)/i
/** Mails qui attendent vraiment une réponse : le dernier de chaque échange, récent, écrit par une personne */
export function toAnswer<T extends MailLine>(l: { r: T; top: boolean; risk?: boolean }[], key: (r: T) => string, done: (k: string) => boolean, now: number, days = 14): T[] {
  const last = new Map<string, T>(); for (const { r } of l) { const k = `${r.mail?.toLowerCase()}|${bare(r.subject)}`, o = last.get(k); if (!o || r.at > o.at) last.set(k, r) }
  return l.filter(({ r, top, risk }) => top && !risk && !r.answered && !r.bulk && !!r.mail && !MUTE.test(r.mail) && now - Date.parse(r.at) < days * 864e5 && last.get(`${r.mail.toLowerCase()}|${bare(r.subject)}`) === r && !done(key(r))).map(x => x.r).sort((a, b) => b.at.localeCompare(a.at))
}
/** L'IA dit qu'il n'y a rien à répondre */
export const noNeed = (tip: string) => /^\s*pas de reponse (utile|necessaire)/.test(fold(tip))
export type Mode = 'non' | 'oui' | 'fond'
export const MODES: Record<Mode, [string, string]> = { non: ['À la demande', 'Tu cliques quand tu veux une réponse.'], oui: ['À l’ouverture', 'YAK rédige quand tu ouvres un mail important.'], fond: ['Dès l’arrivée', 'YAK regarde tes boîtes toutes les 10 minutes et prépare les réponses. Tu relis, tu envoies.'] }
/** Limite par jour, pour que la dépense reste connue */
export const DAILY = 20
