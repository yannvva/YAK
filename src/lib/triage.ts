import type { Data, Follow, MailLine } from '../types.ts'
import { oneLine } from './clean.ts'
import { fold, quickTask } from './quick.ts'
import { addDays, parseAmount } from './logic.ts'

export type Rank = 'top' | 'read' | 'low'
export const RANKS: Record<Rank, string> = { top: 'À traiter', read: 'À lire', low: 'Moins important' }
export type Sorted = { rank: Rank; score: number; /** raisons, la plus forte d'abord */ why: string[]; /** sujet reconnu */ topic?: Topic; risk?: boolean }
export type Topic = 'commande' | 'argent' | 'juridique' | 'devis' | 'rendezvous' | 'securite'

const PUBLIC = /^(gmail|googlemail|outlook|hotmail|live|msn|yahoo|icloud|me|orange|wanadoo|free|sfr|laposte|proton|protonmail|gmx)\./
const domainOf = (mail?: string) => mail?.split('@')[1]?.toLowerCase() ?? ''
/** Sujets reconnus dans l'objet : motif, sujet, poids, raison. Le poids dit ce qu'on perd à ne pas répondre. */
const WORDS: [RegExp, Topic, number, string][] = [
  [/mise en demeure|huissier|commissaire de justice|tribunal|assignation|contentieux|resiliation|urssaf|impots|dgfip|greffe|controle fiscal/, 'juridique', 45, 'Sujet juridique ou administratif'],
  [/litige|chargeback|contestation de paiement|dispute|impaye|relance|retard de paiement|paiement (refuse|echoue)|prelevement (refuse|rejete)|payment failed/, 'argent', 45, 'Argent en jeu'],
  [/(compte|account|annonce|listing|offre).{0,20}(suspend|bloque|desactiv|supprim|deactivat)|domaine.{0,20}expir|expir.{0,20}domaine|certificat.{0,20}expir/, 'securite', 45, 'Un service risque de s’arrêter'],
  [/facture|virement|reglement|acompte|paiement|remboursement|avoir n/, 'argent', 25, 'Parle d’argent'],
  [/commande|livraison|colis|suivi|retour|reclamation|sav\b|echange|rembours|defectueux|casse|numero de suivi/, 'commande', 25, 'Parle d’une commande'],
  [/devis|appel d.offres|marche public|cotation|proposition commerciale|bon de commande|consultation/, 'devis', 25, 'Devis ou marché'],
  [/reunion|rendez-vous|\brdv\b|visite|visio|convocation|chantier/, 'rendezvous', 20, 'Rendez-vous ou réunion'],
  [/urgent|important|rappel|derniere chance avant|sous 48|aujourd.hui/, 'rendezvous', 8, 'Marqué urgent'],
]
const ROBOT = /^(no-?reply|ne-?pas-?repondre|do-?not-?reply|notifications?|newsletter|news|marketing|mailer|mailing|bounce|automat|updates?|promo|hello-news)/
const PROMO = /newsletter|promo|soldes|black friday|code de reduction|-\s?\d{2}\s?%|offre (speciale|exclusive|du)|webinaire|catalogue|nouveautes|jusqu.a -|livraison offerte|derniers jours|decouvrez/
const CODE = /code (de|d.) ?(verification|connexion|securite)|verification code|votre code/
/** Noms souvent imités et leurs vrais domaines : un écart est signalé, jamais jugé */
const BRANDS: [RegExp, RegExp][] = [[/\bamazon\b/, /(^|\.)(amazon\.(com|fr|de|it|es|nl|pl|se|be|ca|ie|eu|jobs|co\.uk|com\.be|com\.tr)|amazonses\.com)$/], [/\bpaypal\b/, /(^|\.)paypal\.(com|fr|be|co\.uk)$/], [/\bstripe\b/, /(^|\.)stripe\.com$/], [/\bovh(cloud)?\b/, /(^|\.)ovh(cloud)?\.(com|net)$/], [/la poste|colissimo|chronopost/, /(^|\.)(laposte|colissimo|chronopost)\.(fr|net|com|info)$|(^|\.)laposte\.fr$/], [/impots|dgfip|direction generale des finances/, /(^|\.)gouv\.fr$/], [/\burssaf\b/, /(^|\.)(urssaf|acoss)\.fr$|(^|\.)gouv\.fr$/], [/\bameli\b|assurance maladie/, /(^|\.)(ameli|assurance-maladie)\.fr$/], [/\bnetlify\b/, /(^|\.)netlify\.com$/], [/\bfirebase\b|google cloud/, /(^|\.)google\.com$/], [/\bmeta\b|\bfacebook\b|\binstagram\b/, /(^|\.)(facebookmail|facebook|instagram|meta|support\.facebook)\.com$/]]

export type Ctx = { known: Map<string, { name: string; role?: string }>; firms: Map<string, string>; rules: Map<string, Rank>; own: Set<string>; now: number }
export function mailContext(d: Pick<Data, 'contacts' | 'follows' | 'secrets' | 'mailboxes'>, now = Date.now()): Ctx {
  const known = new Map(d.contacts.filter(c => c.email).map(c => [c.email!.toLowerCase(), { name: c.name, role: c.role }]))
  return { known, now, firms: new Map(d.contacts.filter(c => c.email && !PUBLIC.test(domainOf(c.email))).map(c => [domainOf(c.email), c.name])), rules: new Map(d.follows.filter(f => f.kind === 'regle' && f.mail && f.rank).map(f => [f.mail!.toLowerCase(), f.rank!])), own: new Set([...d.mailboxes.map(m => m.address), ...d.secrets.filter(s => s.type === 'mail').map(s => s.handle ?? '')].map(x => x.toLowerCase())) }
}
/** Classe un mail d'après l'expéditeur, l'objet et ses en-têtes. Rien ne sort du navigateur. */
export function sortMail(m: MailLine, c: Ctx): Sorted {
  const mail = (m.mail ?? '').toLowerCase(), dom = domainOf(mail), who = c.known.get(mail), firm = who ? undefined : c.firms.get(dom), s = fold(m.subject), name = fold(m.from), rule = c.rules.get(mail)
  const hit = WORDS.filter(w => w[0].test(s)).sort((a, b) => b[2] - a[2])[0], topic = hit?.[1], fake = !who && BRANDS.some(([n, ok]) => n.test(name) && !!dom && !ok.test(dom))
  const why: [number, string][] = [], add = (n: number, t: string) => { why.push([n, t]) }
  if (fake) return { rank: rule ?? 'read', score: 15, why: [`Expéditeur à vérifier : écrit depuis ${dom}`], topic, risk: true }
  if (rule) return { rank: rule, score: rule === 'top' ? 60 : rule === 'read' ? 20 : 0, why: ['Ton choix pour cet expéditeur'], topic }
  if (CODE.test(s)) return { rank: 'low', score: 0, why: ['Code à usage unique'], topic }
  const robot = !!m.bulk || ROBOT.test(mail.split('@')[0]), promo = PROMO.test(s)
  if (who) add(who.role && /client/i.test(who.role) ? 35 : 28, `${who.role ?? 'Contact'} connu`); else if (firm) add(22, `Écrit de chez ${firm}`)
  // Un courrier de masse garde son poids seulement si l'enjeu est réel : litige, impayé, compte suspendu
  if (hit) add(robot && hit[2] < 40 ? 5 : hit[2], hit[3])
  if (!robot && /\?\s*$|\?/.test(m.subject)) add(15, 'Pose une question')
  if (!robot && /^\s*(re|ré|tr|aw) ?:/i.test(m.subject)) add(15, 'Suite d’un échange')
  if (!robot) add(promo ? 0 : 12, 'Écrit par une personne'); else add(-20, m.bulk ? 'Envoi en nombre' : 'Message automatique')
  if (promo && !who) add(-25, 'Publicité ou lettre d’information')
  if (m.star) add(40, 'Suivi dans ta messagerie')
  if (m.answered) return { rank: 'read', score: 8, why: ['Déjà répondu'], topic }
  const score = why.reduce((n, w) => n + w[0], 0), rank: Rank = score >= 37 ? 'top' : score >= 8 ? 'read' : 'low'
  const l = why.filter(w => rank === 'low' ? w[0] < 0 : w[0] > 0).sort((a, b) => Math.abs(b[0]) - Math.abs(a[0])).map(w => w[1])
  return { rank, score, topic, why: l.slice(0, 2) }
}
/** Objet sans Re:, Fwd:, pour rattacher une réponse à sa demande */
export const bare = (s: string) => fold(s).replace(/^(\s*(re|fw|fwd|tr|aw)\s*:)+/i, '').replace(/\s+/g, ' ').trim()
/** Réponses arrivées à ce qu'on attendait */
export const answered = (l: MailLine[], follows: Follow[]) => follows.filter(f => f.kind === 'suivi' && f.state === 'attente').flatMap(f => { const m = l.find(x => x.mail?.toLowerCase() === f.mail?.toLowerCase() && x.at > f.createdAt && bare(x.subject) === bare(f.subject ?? '')); return m ? [{ f, m }] : [] })

export type Spot = { date?: string; dateText?: string; amount?: number; ref?: string; track?: string; phone?: string }
/** Repère dans un message ce qui mérite une fiche : date, montant, référence. L'historique cité est ignoré. */
export function spot(text: string, now: string): Spot {
  const own = text.split('\n').filter(l => !/^\s*>/.test(l)).join('\n').split(/^\s*(?:Le .{5,80} a écrit|-{2,}\s*Message d.origine|De\s?: )/m)[0].slice(0, 6000), out: Spot = {}
  for (const s of own.split(/(?<=[.!?\n])\s+/)) { if (out.date) break; const d = quickTask(s.replace(/[.,;:!?()«»"]/g, ' '), [], now).due; if (d && d >= now && d <= addDays(now, 400)) { out.date = d; out.dateText = s.trim().slice(0, 120) } }
  const sums = [...own.matchAll(/(\d{1,3}(?:[ \u00a0\u202f.]\d{3})+(?:,\d{2})?|\d+(?:[.,]\d{2})?)\s?(?:€|euros?\b|EUR\b)/gi)].map(m => parseAmount(m[1].replace(/\.(?=\d{3})/g, ''))).filter((x): x is number => !!x); if (sums.length) out.amount = Math.max(...sums)
  out.ref = own.match(/(?:facture|commande|devis|référence|réf\.?)\s*(?:n°|no|#|:)?\s*([A-Z0-9][A-Z0-9-]{3,24})\b/)?.[1].match(/.*\d.*/)?.[0]
  out.phone = own.match(/(?:\+33\s?|0)[1-9](?:[\s.-]?\d{2}){4}/)?.[0]
  return out
}
/** Réponses prêtes, celles du sujet d'abord */
const REPLIES: { label: string; topic?: Topic; text: string }[] = [
  { label: 'Je vérifie la commande', topic: 'commande', text: 'Bonjour,\n\nMerci pour votre message. Je vérifie votre commande et je reviens vers vous dès que possible.\n\nCordialement,' },
  { label: 'Facture bien reçue', topic: 'argent', text: 'Bonjour,\n\nJ’ai bien reçu votre message concernant ce règlement. Je le vérifie et je reviens vers vous.\n\nCordialement,' },
  { label: 'Devis bien reçu', topic: 'devis', text: 'Bonjour,\n\nMerci pour votre envoi, je l’ai bien reçu. Je l’étudie et je reviens vers vous.\n\nCordialement,' },
  { label: 'Je confirme ma présence', topic: 'rendezvous', text: 'Bonjour,\n\nJe vous confirme ma présence.\n\nCordialement,' },
  { label: 'Bien reçu', text: 'Bonjour,\n\nMerci pour votre message, je l’ai bien reçu. Je reviens vers vous rapidement.\n\nCordialement,' },
  { label: 'Demander une précision', text: 'Bonjour,\n\nMerci pour votre message. Pouvez-vous me préciser \n\nCordialement,' },
  { label: 'Décliner', text: 'Bonjour,\n\nMerci pour votre proposition. Je ne vais pas y donner suite pour le moment.\n\nCordialement,' },
]
export const repliesFor = (t?: Topic) => [...REPLIES].filter(r => !r.topic || r.topic === t).slice(0, 5)
/** Demande de tri à l'IA : seuls l'expéditeur, l'objet et la date partent */
export const sortAsk = (l: { key: string; m: MailLine }[]) => `Classe ces e-mails pour moi. Dans "answer", écris une ligne par mail, sans rien d'autre : numéro|traiter ou lire ou bas|raison en six mots au plus. « traiter » : une personne ou un organisme attend une action de ma part, ou de l'argent est en jeu. « lire » : utile, sans action. « bas » : publicité, lettre d'information, notification. Laisse "actions" vide.\n\n<mails>\n${l.map(({ m }, i) => `${i + 1}. ${oneLine(m.from, 80)} | ${oneLine(domainOf(m.mail), 80)} | ${oneLine(m.subject, 140)} | ${m.at.slice(0, 10)}`).join('\n')}\n</mails>`
export function readSort(answer: string, keys: string[]): Map<string, { rank: Rank; why: string }> {
  const out = new Map<string, { rank: Rank; why: string }>(), R: Record<string, Rank> = { traiter: 'top', lire: 'read', bas: 'low' }
  for (const l of answer.split('\n')) { const m = /^\s*(\d+)\s*\|\s*(traiter|lire|bas)\s*\|\s*(.*)$/i.exec(l), k = m && keys[+m[1] - 1]; if (k) out.set(k, { rank: R[m[2].toLowerCase()], why: m[3].trim().slice(0, 80) }) }
  return out
}

/* ---------- Rayons : de quoi parle ce mail ---------- */
export type Cat = 'client' | 'argent' | 'admin' | 'livraison' | 'reseaux' | 'technique' | 'pub' | 'autre'
export const CATS: Record<Cat, string> = { client: 'Clients et contacts', argent: 'Factures et paiements', admin: 'Administratif', livraison: 'Commandes et colis', reseaux: 'Réseaux sociaux', technique: 'Sites et outils', pub: 'Publicités', autre: 'Autres' }
const NET = /(^|\.)(facebookmail|facebook|instagram|tiktok|linkedin|twitter|x|pinterest|youtube|snapchat|threads|discord|reddit|whatsapp|meta|trustpilot)\.(com|net|fr)$/, TECH = /(^|\.)(github|gitlab|netlify|vercel|firebase|supabase|cloudflare|ovh|ovhcloud|google|googlemail|gandi|ionos|hostinger|sentry|npmjs|apple|microsoft|openai|anthropic|figma|notion)\.(com|io|net|fr|co|app)$/, PAY = /(^|\.)(stripe|paypal|qonto|shine|revolut|sumup|pennylane|indy|tiime|gocardless|alma)\.(com|fr|co|eu)$/, GOV = /(^|\.)(gouv|urssaf|ameli|inpi|infogreffe|cci|cma-france|francetravail|legalstart|assurance-maladie)\.(fr|com)$|(^|\.)(maif|macif|axa|allianz|groupama|smabtp|mma|generali)\.fr$/, SHIP = /(^|\.)(laposte|colissimo|chronopost|mondialrelay|dhl|ups|fedex|dpd|gls-group|gls-france|sendcloud|shippo)\.(fr|net|com|info|eu)$/
export function catOf(m: MailLine, s: Sorted, c: Ctx): Cat {
  const mail = (m.mail ?? '').toLowerCase(), d = domainOf(mail), t = fold(m.subject), robot = !!m.bulk || ROBOT.test(mail.split('@')[0])
  if (c.known.has(mail) || c.firms.has(d) && !robot) return s.topic === 'argent' && /factur|paie|regle|impay/.test(t) ? 'argent' : 'client'
  if (NET.test(d)) return 'reseaux'; if (GOV.test(d) || s.topic === 'juridique') return 'admin'
  if (robot && PROMO.test(t)) return 'pub'
  if (PAY.test(d) || /facture|recu de paiement|votre recu|invoice|receipt|virement|prelevement|impaye|avoir n|releve/.test(t)) return 'argent'
  if (SHIP.test(d) || robot && /commande|colis|livraison|expedi|order|shipped/.test(t)) return 'livraison'
  if (TECH.test(d) || CODE.test(t) || s.topic === 'securite') return 'technique'
  if (m.bulk) return 'pub'; if (/assurance|attestation|cotisation|kbis|greffe|cfe\b/.test(t)) return 'admin'
  return robot ? 'autre' : 'client'
}
export type Alarm = { kind: 'argent' | 'droit' | 'service' | 'fraude' | 'attente'; label: string; keys: string[] }
/** Ce qui coûte cher si on le rate : montré en haut, au-dessus des onglets */
export function alarms(l: { key: string; m: MailLine; s: Sorted }[], now: number): Alarm[] {
  const pick = (f: (x: (typeof l)[number]) => boolean) => l.filter(f).map(x => x.key), open = (x: (typeof l)[number]) => !x.s.risk && !x.m.answered, live = (x: (typeof l)[number]) => open(x) && x.s.rank === 'top', A: Alarm[] = [
    { kind: 'argent', label: 'Impayé, litige ou paiement refusé', keys: pick(x => live(x) && x.s.topic === 'argent' && x.s.why.includes('Argent en jeu')) },
    { kind: 'droit', label: 'Juridique ou administratif', keys: pick(x => live(x) && x.s.topic === 'juridique') },
    { kind: 'service', label: 'Un service risque de s’arrêter', keys: pick(x => open(x) && x.s.rank !== 'low' && x.s.topic === 'securite') },
    { kind: 'attente', label: 'Sans réponse depuis 2 jours', keys: pick(x => live(x) && !x.m.bulk && now - Date.parse(x.m.at) > 2 * 864e5 && now - Date.parse(x.m.at) < 30 * 864e5) },
    { kind: 'fraude', label: 'Expéditeur à vérifier', keys: pick(x => !!x.s.risk) }]
  return A.filter(x => x.keys.length)
}
/** Projet d'un mail : règle posée à la main, contact, suivi en cours, puis projet de la boîte */
export function projectOfMail(m: MailLine, box: { projectId?: string } | undefined, d: Pick<Data, 'contacts' | 'follows' | 'projects'>): string | undefined {
  const mail = (m.mail ?? '').toLowerCase(), dom = domainOf(mail), f = (x: Follow) => x.mail?.toLowerCase() === mail && !!x.projectId
  return d.follows.find(x => x.kind === 'regle' && f(x))?.projectId ?? d.contacts.find(c => c.email?.toLowerCase() === mail && c.projectId)?.projectId ?? d.follows.find(x => x.kind === 'suivi' && f(x) && bare(x.subject ?? '') === bare(m.subject))?.projectId ?? (dom && !PUBLIC.test(dom) ? d.contacts.find(c => domainOf(c.email) === dom && c.projectId)?.projectId : undefined) ?? box?.projectId
}
/** L'historique donné à l'agent : du plus ancien au plus récent, le plus récent toujours gardé */
export function threadText(l: { at: string; mine: boolean; subject: string; text: string }[], room = 14_000): string {
  const out: string[] = []; let left = room; for (const x of [...l].reverse()) { const t = `[${x.at.slice(0, 10)}] ${x.mine ? 'MOI' : 'LUI'}, objet « ${oneLine(x.subject, 120)} » :\n${x.text.trim().slice(0, 1800)}`; if (t.length > left) break; left -= t.length; out.unshift(t) } return out.join('\n\n')
}
