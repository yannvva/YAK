/** Blocs du Dashboard, dans l'ordre choisi */
export const BLOCKS = {
  chiffres: ['Chiffres clés', 'Résultat, ventes, factures, tâches et sites', 12], priorites: ['À faire maintenant', 'Les actions les plus utiles, à régler sur place', 8], agenda: ['7 prochains jours', 'Tâches, échéances et paiements', 4],
  evolution: ['Évolution', 'Revenus et dépenses, mois par mois', 8], attente: ['En attente de toi', 'À valider, mails, devis sans réponse, bugs', 4], dossiers: ['Mes projets', 'Un accès direct, avec ses urgences', 12], demander: ['Demander à YAK', 'Une question, une réponse calculée', 12],
  factures: ['À encaisser', 'Factures clients en attente', 6], amazon: ['Amazon', 'Ventes, gain net et réassort', 6], bugs: ['Bugs à corriger', 'Les plus graves d’abord', 6], code: ['Derniers push', 'Commits et état des tests', 6], ventes: ['Ventes Stripe', 'Les 30 derniers jours', 8], resultats: ['Résultat par projet', 'Le mois en cours', 4],
  projets: ['Tous les projets', 'Une ligne par dossier', 12], alertes: ['Alertes par dossier', 'Tout ce qui demande une action', 12], historique: ['Dernières mises à jour', 'Modifications, commits et mises en ligne', 12],
} satisfies Record<string, [string, string, number]>
export type Block = keyof typeof BLOCKS
export const ALL = Object.keys(BLOCKS) as Block[], SHORT = ALL.slice(0, 7)
export const same = (a: Block[], b: Block[]) => a.length === b.length && b.every((x, i) => a[i] === x)
/** Choix gardé dans ce navigateur. L'ancien format ne connaissait ni l'ordre ni les blocs récents. */
export function readBlocks(now: string | null, old: string | null): Block[] {
  const list = (s: string | null) => { try { const l = JSON.parse(s ?? 'null'); return Array.isArray(l) ? [...new Set(l.filter((x): x is Block => typeof x === 'string' && Object.hasOwn(BLOCKS, x)))] : [] } catch { return [] } }
  const a = list(now); if (a.length) return a
  const b = list(old); if (!b.length || ['chiffres', 'priorites', 'agenda'].every(x => b.includes(x as Block)) && b.length <= 4) return SHORT
  return b.length >= 13 ? ALL : ALL.filter(x => b.includes(x) || x === 'dossiers')
}
export const move = (l: Block[], b: Block, by: number) => { const i = l.indexOf(b), j = i + by; if (i < 0 || j < 0 || j >= l.length) return l; const n = [...l]; n.splice(i, 1); n.splice(j, 0, b); return n }
