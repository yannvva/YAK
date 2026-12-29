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

const HOST_NET: Record<string, string> = { 'instagram.com': 'instagram', 'facebook.com': 'facebook', 'fb.com': 'facebook', 'tiktok.com': 'tiktok', 'linkedin.com': 'linkedin', 'youtube.com': 'youtube', 'pinterest.com': 'pinterest', 'pinterest.fr': 'pinterest', 'x.com': 'x', 'twitter.com': 'x', 'threads.com': 'threads', 'threads.net': 'threads', 'snapchat.com': 'snapchat', 'wa.me': 'whatsapp', 'business.google.com': 'google', 'maps.google.com': 'google', 'g.page': 'google' }
/** Un lien de profil collé donne le réseau et le nom du compte */
export function fromLink(src: string): { net: string; handle: string; url: string } | null {
  const t = src.trim(); if (!/^(https?:\/\/)?([\w-]+\.)+[a-z]{2,}\/\S/i.test(t)) return null
  let u: URL; try { u = new URL(/^https?:/i.test(t) ? t : 'https://' + t) } catch { return null }
  const h = u.hostname.toLowerCase().replace(/^(www|m|fr|fr-fr|web)\./, ''), net = Object.entries(HOST_NET).find(([k]) => h === k || h.endsWith('.' + k))?.[1]; if (!net) return null
  const l = u.pathname.split('/').filter(Boolean).map(x => { try { return decodeURIComponent(x) } catch { return x } }), page = net === 'facebook' && l[0] === 'profile.php' ? u.searchParams.get('id') ?? '' : ['company', 'in', 'school', 'add', 'c', 'channel', 'user', 'pages'].includes(l[0]) ? l[1] ?? '' : l[0] ?? ''
  if (net === 'google') return { net, handle: '', url: u.href }
  const handle = page.replace(/^@/, ''); if (!/^[\p{L}\p{N}_.\-+]+$/u.test(handle) || ['p', 'reel', 'reels', 'watch', 'share', 'sharer', 'explore', 'login', 'accounts', 'video', 'hashtag', 'search', 'groups'].includes(handle.toLowerCase())) return null
  return { net, handle: net === 'whatsapp' ? handle.replace(/^\+/, '') : '@' + handle, url: '' }
}
/** Prochaine date conseillée pour chaque compte, selon son rythme et ce qui est déjà prévu */
export function plan(l: Account[], posts: Item[], now: string) {
  return l.flatMap(a => { const i = a.item; if (!i || i.state !== 'actif' || !i.every) return []; const next = posts.filter(p => p.projectId === i.projectId && p.state !== 'publie' && p.nets?.includes(a.net) && p.start && p.start >= now).sort((x, y) => x.start!.localeCompare(y.start!))[0], due = i.last ? addDays(i.last, i.every) : now; return [{ a, due: due < now ? now : due, late: Math.max(0, i.last ? daysBetween(due, now) : 0), next }] }).sort((x, y) => +!!x.next - +!!y.next || y.late - x.late || x.due.localeCompare(y.due))
}
/** Limite de longueur du texte sur chaque réseau */
export const LIMIT: Record<string, number> = { instagram: 2200, facebook: 63206, tiktok: 2200, linkedin: 3000, youtube: 5000, pinterest: 500, x: 280, threads: 500, google: 1500, whatsapp: 4096 }
/** Page où publier */
export const POST_AT: Record<string, string> = { instagram: 'https://www.instagram.com/', facebook: 'https://business.facebook.com/latest/composer', tiktok: 'https://www.tiktok.com/upload', linkedin: 'https://www.linkedin.com/feed/', youtube: 'https://studio.youtube.com/', pinterest: 'https://www.pinterest.com/pin-builder/', x: 'https://x.com/compose/post', threads: 'https://www.threads.com/', google: 'https://business.google.com/', snapchat: 'https://my.snapchat.com/' }
