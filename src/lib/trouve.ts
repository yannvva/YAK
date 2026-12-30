import type { Data } from '../types.ts'
/** Un accès repéré sur l'ordinateur : son nom et sa provenance, jamais sa valeur */
export type Found = { id: string; to: 'github' | 'claude' | 'netlify' | 'stripe' | 'supabase' | 'google' | 'ia' | 'local'; name: string; where: string; who?: string; project?: string; expires?: string }
/** Déjà relié dans YAK, donc rien à faire */
export function hasFound(d: Pick<Data, 'secrets' | 'projects' | 'ai'>, x: Found, pid: string, url: string | undefined, norm: (s: string) => string | null | undefined): boolean {
  const s = (id: string) => d.secrets.some(y => y.id === id)
  if (x.to === 'stripe') return !!pid && s('cx-stripe-' + pid); if (x.to === 'supabase') return !!d.projects.find(p => p.id === pid)?.supabaseKey
  if (x.to === 'ia' || x.to === 'local') return !!url && d.ai.some(a => norm(a.url) === norm(url)); return s('cx-' + x.to)
}
/** Rapproche les projets d'un service de ceux de YAK, par le nom */
const flat = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '')
export function matchName<T extends { id: string; name: string; url?: string }>(name: string, l: T[]): T | undefined {
  const n = flat(name); if (n.length < 3) return; const host = (p: T) => flat((p.url ?? '').replace(/^https?:\/\/(www\.)?/, '').split(/[./]/)[0]); const hit = l.filter(p => flat(p.name) === n || host(p) === n); if (hit.length === 1) return hit[0]; if (hit.length) return
  const near = l.filter(p => [flat(p.name), host(p)].some(k => k.length > 3 && (n.includes(k) || n.length > 3 && k.includes(n)))); return near.length === 1 ? near[0] : undefined
}
/** Contrôle automatique, au plus toutes les douze heures */
export const dueCheck = (last: string | null | undefined, now: number) => { const t = Date.parse(last ?? ''); return !(t > now - 12 * 3600_000 && t <= now) }
