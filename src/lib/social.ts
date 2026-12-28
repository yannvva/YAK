import { NETS, type Data, type Item, type Kind, type Project, type Secret } from '../types.ts'
import { addDays, daysBetween } from './logic.ts'

/** Réseaux conseillés selon l'activité : essentiels, puis importants. Un point de départ, pas une règle. */
export const ADVICE: Record<Kind, [string[], string[]]> = {
  boutique: [['instagram', 'facebook', 'tiktok'], ['pinterest', 'youtube', 'whatsapp']],
  amazon: [['instagram', 'tiktok'], ['facebook', 'youtube', 'linkedin']],
  app: [['instagram', 'tiktok', 'youtube'], ['x', 'linkedin', 'threads']],
  site: [['instagram', 'facebook'], ['linkedin', 'google', 'youtube']],
  btp: [['google', 'linkedin', 'facebook'], ['instagram', 'youtube']],
  autre: [['instagram', 'facebook'], ['linkedin']],
}
export const PACE: Record<string, string> = { 0: 'Pas de rythme', 1: 'Tous les jours', 3: '2 à 3 fois par semaine', 7: 'Chaque semaine', 14: 'Deux fois par mois', 30: 'Chaque mois' }
export const keyId = (item: Pick<Item, 'id'>) => 'sn-' + item.id
export type Account = { id: string; net: string; handle?: string; projectId?: string; item?: Item; secret?: Secret }
const same = (a?: string, b?: string) => (a ?? '').replace(/^@/, '').toLowerCase() === (b ?? '').replace(/^@/, '').toLowerCase()
/** Un compte réunit sa fiche publique et son accès chiffré. Les accès déjà présents dans le coffre sont repris. */
export function accountsOf(d: Pick<Data, 'items' | 'secrets'>, pid?: string): Account[] {
  const own = (x: { projectId?: string }) => pid === undefined || x.projectId === pid, items = d.items.filter(i => i.type === 'reseau' && own(i)), used = new Set<string>()
  const soc = d.secrets.filter(s => s.type === 'social' && own(s))
  const l: Account[] = items.map(i => { const s = d.secrets.find(x => x.id === keyId(i)) ?? soc.find(x => !x.id.startsWith('sn-') && !used.has(x.id) && x.projectId === i.projectId && x.net === i.net && same(x.handle, i.handle)); if (s) used.add(s.id); return { id: i.id, net: i.net ?? 'instagram', handle: i.handle, projectId: i.projectId, item: i, secret: s } })
  const order = Object.keys(NETS)
  return ([...l, ...soc.filter(s => !used.has(s.id) && !s.id.startsWith('sn-')).map(s => ({ id: s.id, net: s.net ?? 'instagram', handle: s.handle, projectId: s.projectId, secret: s }))] as Account[]).sort((a, b) => +!!b.item?.core - +!!a.item?.core || order.indexOf(a.net) - order.indexOf(b.net))
}
/** Jours de retard sur le rythme choisi ; null si aucun rythme ou jamais publié */
export const behind = (i: Item | undefined, now: string) => i && i.state === 'actif' && i.every && i.last ? daysBetween(i.last, now) - i.every : null
/** Ce qui manque à un compte, le plus gênant d'abord */
export function gaps(a: Account, now: string): string[] {
  const i = a.item, b = behind(i, now), out: string[] = []
  if (i?.state === 'creer') return ['Compte à créer']
  if (!a.secret) out.push('Identifiants non enregistrés')
  if (i && i.state === 'actif' && !i.two) out.push('Double sécurité à activer')
  if (b !== null && b > 0) out.push(`Publication en retard de ${b} jour${b > 1 ? 's' : ''}`)
  return out
}
/** Comptes repérés dans les liens du projet, pas encore suivis */
export function foundOn(p: Project, l: Account[]): { net: string; handle: string }[] {
  const out: { net: string; handle: string }[] = []
  for (const x of p.links ?? []) for (const [net, [, base]] of Object.entries(NETS)) {
    const h = new URL(base).hostname.replace(/^www\./, ''); let u: URL; try { u = new URL(x.url) } catch { continue }
    if (u.hostname.replace(/^www\./, '') !== h) continue
    const handle = u.pathname.replace(new URL(base).pathname.replace(/\/$/, ''), '').split('/').filter(Boolean)[0]?.replace(/^@/, '')
    if (handle && /^[\w.-]+$/.test(handle) && !['p', 'reel', 'watch', 'sharer', 'share', 'intent', 'channel'].includes(handle) && !l.some(a => a.net === net) && !out.some(o => o.net === net)) out.push({ net, handle })
  }
  return out
}
export const nextPosts = (d: Pick<Data, 'items'>, pid: string | undefined, now: string) => d.items.filter(i => i.type === 'post' && (pid === undefined || i.projectId === pid) && i.state !== 'publie' && i.start && i.start <= addDays(now, 7)).sort((a, b) => a.start!.localeCompare(b.start!))

/** Une publication sortie : sa fiche passe à « Publiée » et la date des comptes visés avance */
export const published = (i: Item, items: Item[], now: string) => [{ c: 'items' as const, id: i.id, part: { state: 'publie', ...(!i.start && { start: now }) } as Partial<Item> }, ...items.filter(a => a.type === 'reseau' && a.projectId === i.projectId && i.nets?.includes(a.net ?? '') && (a.last ?? '') < now).map(a => ({ c: 'items' as const, id: a.id, part: { last: now } as Partial<Item> }))]
