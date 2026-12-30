import type { Hub, Project } from '../types.ts'
import { hostOf } from './logic.ts'
import { parseRepo } from './github.ts'

/*
 * Services reliés une seule fois pour tous les projets. YAK retrouve seul quel site va avec quel dossier, par son domaine ou son dépôt.
 * Uniquement des lectures. Le jeton vient du coffre.
 */
export type HubId = 'netlify' | 'vercel'
export const HUBS: Record<HubId, { name: string; does: string; page: string; how: string }> = {
  netlify: { name: 'Netlify', does: 'Sites, dernière mise en ligne et état', page: 'https://app.netlify.com/user/applications#personal-access-tokens', how: 'Dans « Personal access tokens », crée un jeton nommé YAK avec une date de fin.' },
  vercel: { name: 'Vercel', does: 'Projets, dernière mise en ligne et état', page: 'https://vercel.com/account/settings/tokens', how: 'Crée un jeton nommé YAK, limité à ton équipe, avec une date de fin.' },
}
/** Droits de lecture demandés à Google, pour l'audience et la recherche */
export const GOOGLE = ['https://www.googleapis.com/auth/analytics.readonly', 'https://www.googleapis.com/auth/webmasters.readonly']
export type Get = (url: string, token: string, body?: unknown) => Promise<any>
const say = (name: string, s: number) => new Error(s === 401 ? 'expired' : s === 429 && /Fiches/.test(name) ? 'attente' : s === 403 ? `${name} refuse l’accès. Vérifie les droits${/Google|Analytics|Search|Fiches/.test(name) ? ' et active l’API dans Google Cloud' : ' du jeton'}.` : `${name} a répondu ${s}.`)
export const plain = (name: string, f: typeof fetch = fetch): Get => async (url, token, body) => { let r: Response; try { r = await f(url, { method: body ? 'POST' : 'GET', headers: { authorization: 'Bearer ' + token, ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(20_000) }) } catch { throw new Error('bloque') } if (!r.ok) throw say(name, r.status); return r.json() }

type Site = { name: string; hosts: string[]; repo?: string; admin: string; state: string; at?: string; url?: string }
const STATE: Record<string, string> = { ready: 'En ligne', current: 'En ligne', READY: 'En ligne', error: 'Échec', ERROR: 'Échec', building: 'En cours', BUILDING: 'En cours', enqueued: 'En attente', QUEUED: 'En attente', CANCELED: 'Annulé' }
export async function sitesOf(id: HubId, token: string, get: Get): Promise<Site[]> {
  if (id === 'netlify') return ((await get('https://api.netlify.com/api/v1/sites?per_page=100', token)) as any[]).map(s => ({ name: String(s.name), hosts: [s.custom_domain, ...(s.domain_aliases ?? []), s.ssl_url ?? s.url].map(hostOf).filter(Boolean), repo: parseRepo(s.build_settings?.repo_url), admin: `https://app.netlify.com/projects/${encodeURIComponent(s.name)}`, state: STATE[s.published_deploy?.state] ?? (s.published_deploy ? 'En ligne' : 'Jamais publié'), at: s.published_deploy?.published_at ?? undefined, url: s.ssl_url ?? s.url }))
  return ((await get('https://api.vercel.com/v9/projects?limit=100', token)).projects as any[] ?? []).map(p => { const d = p.targets?.production ?? p.latestDeployments?.[0]; return { name: String(p.name), hosts: [...(d?.alias ?? []), d?.url].map(hostOf).filter(Boolean), repo: p.link?.type === 'github' ? parseRepo(`${p.link.org}/${p.link.repo}`) : undefined, admin: 'https://vercel.com/dashboard', state: d ? STATE[d.readyState] ?? 'En cours' : 'Jamais publié', at: d?.createdAt ? new Date(d.createdAt).toISOString() : undefined, url: d?.alias?.[0] && `https://${d.alias[0]}` } })
}
export const siteFor = (p: Project, l: Site[]) => l.find(s => p.url && s.hosts.includes(hostOf(p.url))) ?? l.find(s => s.repo && s.repo.toLowerCase() === parseRepo(p.repo)?.toLowerCase())

const day = (n: number, now: number) => new Date(now - n * 864e5).toISOString().slice(0, 10)
/** Audience des 28 derniers jours et des 28 d'avant, par domaine */
export async function audience(token: string, hosts: string[], get: Get): Promise<Map<string, NonNullable<Hub['stats']>>> {
  const out = new Map<string, NonNullable<Hub['stats']>>(), props = ((await get('https://analyticsadmin.googleapis.com/v1beta/accountSummaries?pageSize=200', token)).accountSummaries as any[] ?? []).flatMap(a => a.propertySummaries ?? []).slice(0, 60)
  for (const x of props) {
    if (hosts.every(h => out.has(h))) break
    const s = await get(`https://analyticsadmin.googleapis.com/v1beta/${x.property}/dataStreams`, token).catch(() => ({})), h = (s.dataStreams as any[] ?? []).map(d => hostOf(d.webStreamData?.defaultUri)).find(y => hosts.includes(y)); if (!h || out.has(h)) continue
    const r = await get(`https://analyticsdata.googleapis.com/v1beta/${x.property}:runReport`, token, { dateRanges: [{ startDate: '28daysAgo', endDate: 'yesterday', name: 'now' }, { startDate: '56daysAgo', endDate: '29daysAgo', name: 'before' }], metrics: [{ name: 'activeUsers' }, { name: 'screenPageViews' }] })
    const row = (n: string) => (r.rows as any[] ?? []).find(y => y.dimensionValues?.[0]?.value === n)?.metricValues?.map((m: any) => +m.value) ?? [0, 0], a = row('now'), b = row('before')
    out.set(h, { users: a[0], views: a[1], before: b[0], url: `https://analytics.google.com/analytics/web/#/p${String(x.property).split('/')[1]}/reports/intelligenthome` })
  }
  return out
}
/** Clics et recherches Google des 28 derniers jours, par domaine */
export async function searches(token: string, hosts: string[], get: Get, now = Date.now()): Promise<Map<string, NonNullable<Hub['search']>>> {
  const out = new Map<string, NonNullable<Hub['search']>>(), sites = ((await get('https://www.googleapis.com/webmasters/v3/sites', token)).siteEntry as any[] ?? []).filter(s => s.permissionLevel !== 'siteUnverifiedUser').map(s => String(s.siteUrl))
  for (const h of hosts) {
    const s = sites.find(x => x === `sc-domain:${h}`) ?? sites.find(x => x.startsWith('http') && hostOf(x) === h); if (!s) continue
    const base = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(s)}/searchAnalytics/query`, range = { startDate: day(30, now), endDate: day(3, now) }, [sum, top] = await Promise.all([get(base, token, range), get(base, token, { ...range, dimensions: ['query'], rowLimit: 5 })])
    out.set(h, { clicks: sum.rows?.[0]?.clicks ?? 0, shown: sum.rows?.[0]?.impressions ?? 0, top: (top.rows as any[] ?? []).map(r => ({ q: String(r.keys[0]).slice(0, 100), clicks: r.clicks })) })
  }
  return out
}
