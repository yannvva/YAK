import { fold } from './quick.ts'
import type { Project } from '../types.ts'
/* Ce que YAK sait faire tout seul, sans rien modifier d'irréversible : relire, tester, mesurer, compléter */
export type Op = 'tout' | 'site' | 'lire' | 'code' | 'ventes' | 'abonnes' | 'visites' | 'vitesse' | 'societe'
export const OPS: Record<Op, string> = { tout: 'tout mettre à jour', site: 'tester le site', lire: 'lire le site et compléter le dossier', code: 'lire GitHub', ventes: 'lire les ventes Stripe', abonnes: 'relever les abonnés', visites: 'lire Google (visites et recherches)', vitesse: 'mesurer la vitesse', societe: 'compléter la société au registre' }
/** Demande d'une IA ou d'une phrase, traduite en opération connue ; rien d'autre ne passe */
export function opOf(t: string): Op | null {
  const s = fold(t), only = [/abonn|follower/, /github|commit|push|depot/, /vente|stripe|paiement/, /vitesse|pagespeed/, /siren|registre|kbis/, /visite|analytics|search console/].filter(r => r.test(s)).length
  // « Mets à jour toutes les ventes » ne parle que des ventes
  if (only !== 1 && /\b(tout|toutes?|tous)\b/.test(s) && /(mettre|mets|met|remets|remettre|actualis|rafraich|mise|relis|relire|jour)/.test(s)) return 'tout'
  if (/abonn|follower/.test(s)) return 'abonnes'; if (/github|commit|push|depot|\bcode\b/.test(s)) return 'code'; if (/vente|stripe|paiement/.test(s)) return 'ventes'; if (/vitesse|pagespeed|performance/.test(s)) return 'vitesse'; if (/societe|siren|registre|kbis/.test(s)) return 'societe'; if (/visite|google|analytics|search console/.test(s)) return 'visites'
  if (/(lire|lis|complete|remplis)/.test(s) && /(site|dossier|fiche)/.test(s)) return 'lire'; if (/(teste|tester|verifie|controle)/.test(s) || /\bsite\b/.test(s)) return 'site'; if (/(actualis|rafraich|mets? a jour|mettre a jour|mise a jour)/.test(s)) return 'tout'; return null
}
/** « faire : tester le site, RYTU » */
export function askedOp(need: string): { op: Op; name: string } | null { const m = need.match(/^faire\s*:\s*([^,]+)(?:,\s*(.+))?$/i), op = m && opOf(m[1]); return op ? { op, name: m![2]?.trim() ?? '' } : null }
/** Ordre simple tapé dans la conversation : fait sans passer par l'IA */
export function orderOf(q: string, ps: Project[], here?: string): { op: Op; ids?: string[] } | null {
  const s = fold(q).trim().replace(/[.!?]+$/, ''); if (s.length > 90 || !/^(?:yak[, ]+)?(?:peux tu |tu peux |il faut |merci de |stp )?(actualis|rafraich|mets|met|mettre|mise a jour|teste|tester|releve|relever|relis|relire|mesure|verifie le site|lis le site|lire github)/.test(s)) return null
  if (/^(?:yak[, ]+)?(?:peux tu |tu peux |il faut |merci de |stp )?(mets|met|mettre)\b/.test(s) && !/a jour/.test(s)) return null; if (/a jour/.test(s) && /\b(tache|contact|note|prix|stock|devis|facture|mail|rdv|numero|adresse|telephone)\b/.test(s)) return null
  const op = opOf(s), named = ps.filter(p => new RegExp(`(^|[^a-z0-9])${fold(p.name).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}([^a-z0-9]|$)`).test(s)); return op ? { op, ids: named.length ? named.map(p => p.id) : here ? [here] : undefined } : null
}
export const OPS_RULES = `

Mettre à jour toi-même : tu peux relire les sources avant de répondre. Dans need, écris « faire : opération, nom du projet » (sans projet : tous). Opérations : ${Object.values(OPS).join(' ; ')}. Fais-le dès qu'il demande de mettre à jour, vérifier, tester ou contrôler, ou quand sa question porte sur l'état actuel d'un projet. YAK te rend le constat, puis tu réponds avec ces chiffres. Ne dis jamais que tu ne peux pas le faire.`
/** Les méthodes que l'agent peut ouvrir lui-même, quand celle qu'il lui faut n'est pas jointe */
export const methodRules = (names: string[], joined: string) => { const l = names.filter(n => !joined.includes(`<savoir_faire nom="${n}">`)); return l.length ? `\n\nMéthodes que tu peux ouvrir : ${l.join(' ; ')}. Si l'une correspond mieux à la demande que celles déjà jointes, écris dans need « méthode : nom exact », puis suis-la. Une question simple n'en a pas besoin.` : '' }
export const askedMethod = (need: string, l: { name: string; body: string }[]) => { const n = need.match(/^m[ée]thode\s*:\s*(.+)$/i)?.[1]; return n === undefined ? undefined : l.find(s => fold(s.name) === fold(n.trim())) ?? null }
