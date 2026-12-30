import type { Get } from './hub.ts'
/* Search Console, Analytics et fiches Google : des lectures seulement */
export type GRow = { k: string; clicks: number; shown: number; rate: number; pos: number }
export type Sum = Omit<GRow, 'k'>
export type SearchView = { sum: Sum; was: Sum; days: GRow[]; queries: GRow[]; pages: GRow[]; countries: GRow[]; devices: GRow[]; maps: { path: string; at?: string; bad: number }[] }
const SC = 'https://www.googleapis.com/webmasters/v3/sites', iso = (n: number, now: number) => new Date(now - n * 864e5).toISOString().slice(0, 10)
const row = (r: any): GRow => ({ k: String(r?.keys?.[0] ?? ''), clicks: r?.clicks ?? 0, shown: r?.impressions ?? 0, rate: r?.ctr ?? 0, pos: r?.position ?? 0 })
export const nameOfSite = (s: string) => s.replace(/^sc-domain:/, '').replace(/^https?:\/\//, '').replace(/\/$/, '')
export async function scSites(token: string, get: Get): Promise<string[]> { return ((await get(SC, token)).siteEntry as any[] ?? []).filter(s => s.permissionLevel !== 'siteUnverifiedUser').map(s => String(s.siteUrl)).sort((a, b) => nameOfSite(a).localeCompare(nameOfSite(b))) }
/** Les chiffres d'un site sur la période, comparés à la période d'avant. Google a deux à trois jours de retard. */
export async function scView(site: string, days: number, token: string, get: Get, now = Date.now()): Promise<SearchView> {
  const b = `${SC}/${encodeURIComponent(site)}`, q = (d: string[], n: number, from = days + 2, to = 3) => get(b + '/searchAnalytics/query', token, { startDate: iso(from, now), endDate: iso(to, now), dimensions: d, rowLimit: n }).then(r => (r.rows as any[] ?? []).map(row))
  const [sum, was, perDay, queries, pages, countries, devices, maps] = await Promise.all([q([], 1), q([], 1, days * 2 + 2, days + 3), q(['date'], 500), q(['query'], 100), q(['page'], 100), q(['country'], 10), q(['device'], 5), get(b + '/sitemaps', token).then(r => (r.sitemap as any[] ?? []).map(m => ({ path: String(m.path), at: m.lastDownloaded as string | undefined, bad: Number(m.errors ?? 0) })), () => [])]), zero = row({})
  return { sum: sum[0] ?? zero, was: was[0] ?? zero, days: Array.from({ length: days }, (_, i) => iso(days + 2 - i, now)).map(k => perDay.find(x => x.k === k) ?? { ...zero, k }), queries, pages, countries, devices, maps }
}
/** Recherches déjà affichées mais mal placées : un petit effort peut rapporter des visites */
export const chances = (l: GRow[]) => l.filter(r => r.pos > 3.5 && r.pos <= 20 && r.shown >= 20).sort((a, b) => b.shown / b.pos - a.shown / a.pos).slice(0, 5)
export type Place = { id: string; /** compte et fiche, pour lire les avis */ path?: string; name: string; address: string; phone?: string; site?: string; maps?: string; review?: string; open?: boolean; stats?: { k: string; n: number }[] }
const DAILY: [string, string[]][] = [['Vues de la fiche', ['BUSINESS_IMPRESSIONS_DESKTOP_MAPS', 'BUSINESS_IMPRESSIONS_DESKTOP_SEARCH', 'BUSINESS_IMPRESSIONS_MOBILE_MAPS', 'BUSINESS_IMPRESSIONS_MOBILE_SEARCH']], ['Appels', ['CALL_CLICKS']], ['Clics vers le site', ['WEBSITE_CLICKS']], ['Itinéraires', ['BUSINESS_DIRECTION_REQUESTS']]]
/** Fiches d'établissement du compte, avec les chiffres des 28 derniers jours */
export async function places(token: string, get: Get, now = Date.now()): Promise<Place[]> {
  const acc = (await get('https://mybusinessaccountmanagement.googleapis.com/v1/accounts?pageSize=20', token)).accounts as any[] ?? [], out: Place[] = [], day = (n: number, k: string) => { const d = new Date(now - n * 864e5); return `dailyRange.${k}.year=${d.getUTCFullYear()}&dailyRange.${k}.month=${d.getUTCMonth() + 1}&dailyRange.${k}.day=${d.getUTCDate()}` }
  for (const a of acc) for (const l of (await get(`https://mybusinessbusinessinformation.googleapis.com/v1/${a.name}/locations?pageSize=100&readMask=name,title,storefrontAddress,phoneNumbers,websiteUri,metadata,openInfo`, token)).locations as any[] ?? []) {
    if (out.some(x => x.id === l.name)) continue; const ad = l.storefrontAddress, p: Place = { id: String(l.name), path: `${a.name}/${l.name}`, name: String(l.title ?? ''), address: [...(ad?.addressLines ?? []), [ad?.postalCode, ad?.locality].filter(Boolean).join(' ')].filter(Boolean).join(', '), phone: l.phoneNumbers?.primaryPhone, site: l.websiteUri, maps: l.metadata?.mapsUri, review: l.metadata?.newReviewUri, open: l.openInfo?.status ? l.openInfo.status === 'OPEN' : undefined }
    try { const r = await get(`https://businessprofileperformance.googleapis.com/v1/${l.name}:fetchMultiDailyMetricsTimeSeries?${DAILY.flatMap(x => x[1]).map(m => 'dailyMetrics=' + m).join('&')}&${day(31, 'startDate')}&${day(3, 'endDate')}`, token), t = new Map<string, number>(); for (const s of (r.multiDailyMetricTimeSeries as any[] ?? []).flatMap(x => x.dailyMetricTimeSeries ?? [])) t.set(s.dailyMetric, (s.timeSeries?.datedValues as any[] ?? []).reduce((n, v) => n + Number(v.value ?? 0), 0)); p.stats = DAILY.map(([k, m]) => ({ k, n: m.reduce((n, x) => n + (t.get(x) ?? 0), 0) })) } catch { /* la fiche reste utile sans ses chiffres */ }
    out.push(p)
  }
  return out
}
export type GReview = { id: string; who: string; stars: number; text?: string; at: string; reply?: string }
const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 }
/** Derniers avis d'une fiche. Google ajoute parfois une traduction : seul le texte d'origine est gardé. */
export async function reviewsOf(path: string, token: string, get: Get): Promise<GReview[]> { return ((await get(`https://mybusiness.googleapis.com/v4/${path}/reviews?pageSize=50&orderBy=updateTime%20desc`, token)).reviews as any[] ?? []).flatMap(r => STARS[r.starRating] ? [{ id: String(r.reviewId), who: r.reviewer?.isAnonymous ? 'Client Google' : String(r.reviewer?.displayName ?? 'Client Google'), stars: STARS[r.starRating], text: r.comment ? String(r.comment).split(/\n\n\(Translated by Google\)/)[0].replace(/^\(Translated by Google\)[\s\S]*\(Original\)\s*/, '').trim() : undefined, at: String(r.createTime ?? ''), reply: r.reviewReply?.comment }] : []) }
