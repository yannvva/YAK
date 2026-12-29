import type { Saved } from '../types.ts'
/** Dépôts de savoir-faire connus. Étoiles relevées dans un classement public daté du 1er novembre 2026 : « Actualiser » lit le vrai chiffre. */
const K = (repo: string, stars: number, use: string, tags: string[], first?: boolean): Known => ({ repo, stars, use, tags, first })
export type Known = { repo: string; stars: number; use: string; tags: string[]; first?: boolean }
export const KNOWN: Known[] = [
  K('anthropics/skills', 185947, 'La collection officielle d’Anthropic : Word, Excel, PowerPoint, PDF, design et création de savoir-faire.', ['documents', 'officiel'], true),
  K('coreyhaines31/marketingskills', 57705, 'Référencement, textes de vente, conversion et croissance. Utile pour une boutique, une application ou un site.', ['marketing', 'SEO'], true),
  K('addyosmani/agent-skills', 112277, 'Qualité de code pour la production : tests, revue, performance.', ['code'], true),
  K('vercel-labs/agent-skills', 33314, 'React, Next.js et déploiement. Proche de la technique de tes sites.', ['code', 'React'], true),
  K('cloudflare/security-audit-skill', 55453, 'Audit de sécurité avant une mise en ligne.', ['sécurité'], true),
  K('thedotmack/claude-mem', 108020, 'Mémoire durable entre deux sessions de code.', ['mémoire'], true),
  K('obra/superpowers', 310138, 'Une méthode complète : cadrer, planifier, tester, relire.', ['code', 'méthode']),
  K('mattpocock/skills', 308526, 'Petits savoir-faire de développement à combiner.', ['code']),
  K('multica-ai/andrej-karpathy-skills', 227562, 'Un seul fichier de règles : réfléchir avant, rester simple.', ['code', 'méthode']),
  K('JuliusBrussee/caveman', 116552, 'Réponses très courtes pour dépenser moins de jetons.', ['jetons']),
  K('nextlevelbuilder/ui-ux-pro-max-skill', 143473, 'Choix de design et d’ergonomie pour le web et le mobile.', ['design']),
  K('pbakaus/impeccable', 98420, 'Finitions d’interface.', ['design']),
  K('emilkowalski/skills', 52479, 'Animations et interactions soignées.', ['design']),
  K('blader/humanizer', 63006, 'Rend un texte plus naturel.', ['textes']),
  K('mvanhorn/last30days-skill', 66135, 'Cherche ce qui se dit d’un sujet depuis 30 jours.', ['recherche']),
  K('googleworkspace/cli', 32025, 'Gmail, Drive et Agenda en ligne de commande.', ['Google']),
  K('phuryn/pm-skills', 27578, 'Gestion de produit et priorités.', ['produit']),
  K('anthropics/claude-plugins-official', 45590, 'L’annuaire d’extensions géré par Anthropic.', ['officiel']),
  K('ComposioHQ/awesome-claude-skills', 78458, 'Une grande liste de savoir-faire à explorer.', ['liste']),
]
/** Lit une adresse GitHub : dépôt, et chemin d'un fichier ou d'un dossier s'il y en a un */
export function readUrl(s: string): { repo: string; path?: string } | undefined {
  const t = s.trim(), m = t.match(/^(?:https?:\/\/)?(?:www\.)?github\.com\/([\w-]+)\/([\w.-]+?)(?:\.git)?(?:\/(?:tree|blob)\/[^/]+\/([^?#]+))?\/?(?:[?#].*)?$/i) ?? t.match(/^(?:https?:\/\/)?raw\.githubusercontent\.com\/([\w-]+)\/([\w.-]+)\/(?:refs\/heads\/)?[^/]+\/([^?#]+)$/i) ?? t.match(/^([\w-]+)\/([\w.-]+)$/)
  if (!m || /^\.+$/.test(m[2]) || m[3]?.split('/').includes('..')) return
  return { repo: `${m[1]}/${m[2]}`, path: m[3] ? decodeURIComponent(m[3]).replace(/\/$/, '') : undefined }
}
export const linkOf = (s: Pick<Saved, 'repo' | 'path'>) => `https://github.com/${s.repo}${s.path ? `/tree/HEAD/${s.path}` : ''}`
/** Découpe un SKILL.md : nom, description, méthode */
export function readSkill(t: string, name: string) {
  const m = t.replace(/^\ufeff/, '').match(/^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/), head = m?.[1] ?? '', get = (k: string) => { const x = head.match(new RegExp(`^${k}:[ \\t]*(.*(?:\\r?\\n[ \\t]+.*)*)`, 'm'))?.[1]; return x?.replace(/^[>|][+-]?\s*/, '').replace(/\s*\r?\n\s*/g, ' ').replace(/^["']|["']$/g, '').trim() || undefined }
  return { name: (get('name') ?? name).slice(0, 80), when: (get('description') ?? '').slice(0, 1000), body: (m?.[2] ?? t).trim().slice(0, 60_000) }
}
