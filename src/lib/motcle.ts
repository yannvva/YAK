import { fold } from './quick.ts'
import type { Get } from './hub.ts'
import type { GRow } from './gsc.ts'
/* Ce que Google envoie : pages et recherches qui montent ou baissent, et le prochain article utile. Que des lectures. */
export type Pair = GRow & { page: string }
export type Words = { q: GRow[]; q0: GRow[]; p: GRow[]; p0: GRow[]; pairs: Pair[]; pairs0: Pair[] }
const SC = 'https://www.googleapis.com/webmasters/v3/sites', iso = (n: number, now: number) => new Date(now - n * 864e5).toISOString().slice(0, 10)
const row = (r: any): GRow => ({ k: String(r?.keys?.[0] ?? ''), clicks: r?.clicks ?? 0, shown: r?.impressions ?? 0, rate: r?.ctr ?? 0, pos: r?.position ?? 0 })
/** 28 jours, comparés aux 28 d'avant : quatre semaines pleines des deux côtés */
export async function scWords(site: string, token: string, get: Get, now = Date.now()): Promise<Words> {
  const u = `${SC}/${encodeURIComponent(site)}/searchAnalytics/query`, ask = (dimensions: string[], old: boolean, rowLimit: number) => get(u, token, { startDate: iso(old ? 58 : 30, now), endDate: iso(old ? 31 : 3, now), dimensions, rowLimit }).then(r => r.rows as any[] ?? []), pair = (r: any): Pair => ({ ...row(r), page: String(r?.keys?.[1] ?? '') })
  const [q, q0, p, p0, a, b] = await Promise.all([ask(['query'], false, 1000), ask(['query'], true, 1000), ask(['page'], false, 500), ask(['page'], true, 500), ask(['query', 'page'], false, 2000), ask(['query', 'page'], true, 2000)]); return { q: q.map(row), q0: q0.map(row), p: p.map(row), p0: p0.map(row), pairs: a.map(pair), pairs0: b.map(pair) }
}
/** Position jour par jour des recherches suivies, sur 90 jours, en une seule lecture */
export async function scTrack(site: string, words: string[], token: string, get: Get, now = Date.now()): Promise<Map<string, GRow[]>> {
  const out = new Map<string, GRow[]>(words.map(w => [w, []])); if (!words.length) return out; const esc = words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')
  const r = await get(`${SC}/${encodeURIComponent(site)}/searchAnalytics/query`, token, { startDate: iso(92, now), endDate: iso(3, now), dimensions: ['query', 'date'], rowLimit: 10000, dimensionFilterGroups: [{ filters: [{ dimension: 'query', operator: 'includingRegex', expression: `^(${esc})$` }] }] })
  for (const x of r.rows as any[] ?? []) out.get(String(x.keys?.[0]))?.push({ ...row(x), k: String(x.keys?.[1]) }); for (const l of out.values()) l.sort((a, b) => a.k.localeCompare(b.k)); return out
}
export type Trend = { k: string; clicks: number; was: number; d: number; shown: number; shown0: number; pos: number; pos0: number; why: string; /** recherche qui explique le mouvement */ by?: string }
const dec = (n: number) => n.toLocaleString('fr-FR', { maximumFractionDigits: 1 })
export function whyMove(t: Omit<Trend, 'why'>): string {
  if (!t.shown0) return 'Nouvelle dans Google'; if (!t.shown) return 'N’apparaît plus dans Google'; const slip = t.pos - t.pos0, seen = t.shown / t.shown0 - 1
  if (t.d < 0) return slip >= 1 ? `Recule de la place ${dec(t.pos0)} à ${dec(t.pos)}` : seen <= -.2 ? 'Moins recherchée, à la même place' : 'Même place, moins de clics : titre ou description à revoir'
  return slip <= -1 ? `Monte de la place ${dec(t.pos0)} à ${dec(t.pos)}` : seen >= .2 ? 'Plus recherchée' : 'Plus de clics à la même place'
}
/** Mouvements nets : au moins deux clics et 20 % d'écart. Un petit écart est du hasard. */
export function trends(now: GRow[], old: GRow[], pairs: Pair[] = [], pairs0: Pair[] = []): { up: Trend[]; down: Trend[] } {
  const o = new Map(old.map(r => [r.k, r])), n = new Map(now.map(r => [r.k, r])), all = [...new Set([...n.keys(), ...o.keys()])].map((k): Trend => { const a = n.get(k), b = o.get(k), t = { k, clicks: a?.clicks ?? 0, was: b?.clicks ?? 0, d: (a?.clicks ?? 0) - (b?.clicks ?? 0), shown: a?.shown ?? 0, shown0: b?.shown ?? 0, pos: a?.pos ?? 0, pos0: b?.pos ?? 0 }; return { ...t, why: whyMove(t) } }).filter(t => Math.abs(t.d) >= 2 && Math.abs(t.d) >= Math.max(t.was, 1) * .2)
  const by = (t: Trend): Trend => { if (!pairs.length && !pairs0.length) return t; const d = new Map<string, number>(); for (const x of pairs) if (x.page === t.k) d.set(x.k, (d.get(x.k) ?? 0) + x.clicks); for (const x of pairs0) if (x.page === t.k) d.set(x.k, (d.get(x.k) ?? 0) - x.clicks); const l = [...d].sort((a, b) => t.d < 0 ? a[1] - b[1] : b[1] - a[1])[0]; return l && Math.sign(l[1]) === Math.sign(t.d) ? { ...t, by: l[0] } : t }
  return { up: all.filter(t => t.d > 0).sort((a, b) => b.d - a.d).slice(0, 15).map(by), down: all.filter(t => t.d < 0).sort((a, b) => a.d - b.d).slice(0, 15).map(by) }
}
/** Part de clics habituelle selon la place : un ordre de grandeur, pas une promesse */
const CTR = [.27, .15, .1, .07, .05, .04, .03, .025, .02, .018], ctr = (p: number) => p <= 10 ? CTR[Math.max(0, Math.round(p) - 1)] : p <= 20 ? .008 : .003
const STOP = new Set('le la les un une des du de d l et ou en au aux pour sur dans avec sans par quel quelle quels quelles comment pourquoi quand combien est ce que qui son sa ses mon ma mes ton ta tes a the of'.split(' ')), stems = (s: string) => [...new Set(fold(s).split(/[^a-z0-9]+/).filter(w => w.length > 2 && !STOP.has(w)).map(w => w.replace(/(aux|eux|s|x)$/, '').slice(0, 7)))]
export type Idea = { key: string; k: string; also: string[]; shown: number; pos: number; /** clics de plus par mois si la page arrive troisième */ gain: number; kind: 'article' | 'ameliorer'; page?: string; question: boolean }
const home = (u: string) => { try { return new URL(u).pathname.replace(/\/$/, '') === '' } catch { return true } }
/** Recherches où Google te montre déjà, regroupées par sujet : un article si aucune page n'en parle, sinon la page à améliorer */
export function ideas(w: Pick<Words, 'q' | 'pairs'>, brand: string[] = []): Idea[] {
  const mine = brand.map(b => fold(b).replace(/[^a-z0-9]/g, '')).filter(b => b.length > 2), l = w.q.filter(r => r.shown >= 10 && r.pos > 3.5 && stems(r.k).length && !mine.some(b => fold(r.k).replace(/[^a-z0-9]/g, '').includes(b))).sort((a, b) => b.shown - a.shown), groups: { s: string[]; l: GRow[] }[] = []
  for (const r of l) { const s = stems(r.k), g = groups.find(g => { const same = s.filter(x => g.s.includes(x)).length; return same / Math.min(s.length, g.s.length) >= .67 && (same > 1 || Math.min(s.length, g.s.length) === 1) }); if (g) g.l.push(r); else groups.push({ s, l: [r] }) }
  return groups.map((g): Idea => { const shown = g.l.reduce((n, r) => n + r.shown, 0), pos = g.l.reduce((n, r) => n + r.pos * r.shown, 0) / shown, gain = Math.round(g.l.reduce((n, r) => n + Math.max(0, r.shown * (ctr(3) - Math.max(r.rate, ctr(r.pos) * .5))), 0)), ks = new Set(g.l.map(r => r.k)), pages = new Map<string, number>(); for (const p of w.pairs) if (ks.has(p.k)) pages.set(p.page, (pages.get(p.page) ?? 0) + p.shown); const page = [...pages].sort((a, b) => b[1] - a[1])[0]?.[0]
    let path = ''; try { path = fold(decodeURIComponent(new URL(page!).pathname)) } catch { /* aucune page */ } const about = !!page && !home(page) && (pos <= 6 || g.s.filter(s => path.includes(s)).length >= Math.ceil(g.s.length / 2)); return { key: g.s.join('-'), k: g.l[0].k, also: g.l.slice(1, 6).map(r => r.k), shown, pos, gain, kind: about ? 'ameliorer' : 'article', page, question: g.l.some(r => /^(comment|pourquoi|quel|quelle|combien|quand|ou |est-ce|faut-il|peut-on)/.test(fold(r.k))) } }).filter(i => i.gain >= 1).sort((a, b) => b.gain * (b.question ? 1.2 : 1) - a.gain * (a.question ? 1.2 : 1)).slice(0, 12)
}
/** Deux de tes pages se gênent sur la même recherche */
export function rivals(pairs: Pair[]): { k: string; pages: string[] }[] { const by = new Map<string, Pair[]>(); for (const p of pairs) if (p.shown >= 15) by.set(p.k, [...(by.get(p.k) ?? []), p]); return [...by].flatMap(([k, l]) => { const s = l.sort((a, b) => b.shown - a.shown), t = s.reduce((n, x) => n + x.shown, 0); return s.length > 1 && s[1].shown > t * .3 && s[0].pos > 3 ? [{ k, pages: s.slice(0, 2).map(x => x.page) }] : [] }).slice(0, 5) }
export const articleAsk = (i: Idea, name: string, url?: string) => i.kind === 'article' ? `Écris un article pour ${name}${url ? ` (${url})` : ''}, pour la recherche « ${i.k} ».${i.also.length ? ` Réponds aussi à : ${i.also.map(x => `« ${x} »`).join(', ')}.` : ''} Donne le titre Google (60 signes au plus), la description (150 au plus), l'adresse courte, puis l'article complet avec des intertitres. Réponds à la question dès le premier paragraphe. N'invente aucun chiffre ni avis : mets [à compléter] là où il me faut une information.` : `Améliore ma page ${i.page} pour la recherche « ${i.k} », où je suis en place ${dec(i.pos)}.${i.also.length ? ` Recherches proches : ${i.also.map(x => `« ${x} »`).join(', ')}.` : ''} Lis la page, puis donne un nouveau titre Google (60 signes au plus), une description (150 au plus) et les paragraphes à ajouter ou à changer. N'invente aucun chiffre.`
