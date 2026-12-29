import type { AiServer, Sync } from '../types.ts'

/** Prix par million de jetons : lus, relus depuis le cache, écrits */
export type Price = { in: number; out: number; cache?: number; /** multiplié aux heures pleines */ peak?: number }
export type Wallet = NonNullable<Sync['wallet']>
const host = (s: Pick<AiServer, 'url'>) => { try { return new URL(s.url).host } catch { return '' } }
export const isDeepSeek = (s: Pick<AiServer, 'url'>) => host(s) === 'api.deepseek.com', isRouter = (s: Pick<AiServer, 'url'>) => host(s) === 'openrouter.ai'
/** Tarif officiel de DeepSeek (api-docs.deepseek.com), relu le 28 décembre 2026 */
export const DEEPSEEK_AT = '2026-12-28', DEEPSEEK: Record<string, Price> = { 'deepseek-flash': { in: .15, cache: .003, out: .6, peak: 2 }, 'deepseek-v4-pro': { in: .66, cache: .022, out: 1.98, peak: 2 } }
/** Heures pleines de DeepSeek : 1 h à 4 h et 6 h à 10 h UTC, du lundi au vendredi */
export const peakAt = (d: Date) => { const h = d.getUTCHours(), w = d.getUTCDay(); return w > 0 && w < 6 && (h >= 1 && h < 4 || h >= 6 && h < 10) }
export function priceOf(s: AiServer, model: string): (Price & { from: 'main' | 'officiel' | 'catalogue' }) | undefined {
  if (s.priceIn !== undefined || s.priceOut !== undefined) return { in: s.priceIn ?? 0, out: s.priceOut ?? 0, from: 'main' }
  if (isDeepSeek(s)) { const p = DEEPSEEK[model] ?? (/flash|chat|reasoner/.test(model) ? DEEPSEEK['deepseek-flash'] : /pro/.test(model) ? DEEPSEEK['deepseek-v4-pro'] : undefined); return p && { ...p, from: 'officiel' } }
  const p = s.prices?.[model]; return p && { ...p, from: isRouter(s) ? 'officiel' : 'catalogue' }
}
export function costOf(s: AiServer, model: string, u: { input: number; cached: number; output: number }, at = new Date()): number | null {
  const p = priceOf(s, model); if (!p) return null; const c = Math.min(u.cached, u.input), k = p.peak && peakAt(at) ? p.peak : 1
  return k * ((u.input - c) * p.in + c * (p.cache ?? p.in) + u.output * p.out) / 1e6
}
const MAKER: Record<string, string> = { 'api.openai.com': 'openai/', 'api.mistral.ai': 'mistralai/', 'generativelanguage.googleapis.com': 'google/', 'openrouter.ai': '' }
/** Prix publics du jour, lus dans le catalogue ouvert d'OpenRouter */
export async function readPrices(s: AiServer, f: typeof fetch = fetch): Promise<Record<string, Price> | undefined> {
  const pre = MAKER[host(s)]; if (pre === undefined) return
  const r = await f('https://openrouter.ai/api/v1/models', { signal: AbortSignal.timeout(20_000) }); if (!r.ok) return
  const all = new Map<string, any>(((await r.json()).data ?? []).map((m: any) => [m.id, m.pricing])), out: Record<string, Price> = {}
  for (const m of [...new Set([s.model, ...s.models ?? []])]) { const id = pre + m.replace(/^models\//, ''), p = all.get(id) ?? all.get(id.replace(/-(latest|\d{4}-?\d{2}-?\d{2}|\d{4})$/, '')), n = (v: unknown) => Math.round(Number(v) * 1e12) / 1e6; if (p && Number(p.prompt) >= 0 && Number(p.completion) >= 0) out[m] = { in: n(p.prompt), out: n(p.completion), ...(p.input_cache_read && { cache: n(p.input_cache_read) }) } }
  return Object.keys(out).length ? out : undefined
}
/** Ce que le fournisseur dit de ton compte : solde restant, ou total consommé */
export async function readWallet(s: AiServer, key: string, f: typeof fetch = fetch): Promise<{ currency: string; left?: number; used?: number } | undefined> {
  const url = isDeepSeek(s) ? 'https://api.deepseek.com/user/balance' : isRouter(s) ? 'https://openrouter.ai/api/v1/key' : ''; if (!url) return
  const r = await f(url, { headers: { authorization: 'Bearer ' + key }, signal: AbortSignal.timeout(20_000) }); if (r.status === 401) throw new Error('Clé refusée. Recopie-la en entier, ou crées-en une nouvelle.'); if (!r.ok) throw new Error(`Le solde n’est pas lisible (réponse ${r.status}).`)
  const j = await r.json(); if (isRouter(s)) { const used = Number(j.data?.usage); return Number.isFinite(used) ? { currency: 'USD', used, ...(typeof j.data.limit_remaining === 'number' && { left: j.data.limit_remaining }) } : undefined }
  const b = (j.balance_infos ?? []).find((x: any) => x.currency === 'USD' && Number(x.total_balance) > 0) ?? (j.balance_infos ?? []).find((x: any) => Number(x.total_balance) > 0) ?? j.balance_infos?.[0], left = Number(b?.total_balance); return Number.isFinite(left) ? { currency: b.currency, left } : undefined
}
/** Ajoute un relevé ; deux relevés identiques de suite n'en font qu'un */
export function logWallet(old: Wallet | undefined, now: { currency: string; left?: number; used?: number }, at: string): Wallet {
  const v = now.used ?? now.left ?? 0, same = old && old.currency === now.currency && (old.used === undefined) === (now.used === undefined), log = same ? [...old.log] : []
  if (log.length > 1 && log.at(-1)![1] === v && log.at(-2)![1] === v) log.pop(); log.push([at, v]); return { ...now, log: log.slice(-400) }
}
/** Dépense réelle depuis une date : les baisses du solde. Une hausse est une recharge, elle ne compte pas. */
export function spentSince(w: Wallet | undefined, from: string): { sum: number; since?: string } {
  if (!w) return { sum: 0 }; const sign = w.used === undefined ? -1 : 1; let sum = 0, since: string | undefined
  w.log.forEach(([at, v], i) => { if (at < from) return; since ??= i ? w.log[i - 1][0] : at; if (i) { const d = sign * (v - w.log[i - 1][1]); if (d > 0) sum += d } }); return { sum: Math.round(sum * 1e6) / 1e6, since: since && since < from ? from : since }
}
/** Cours du jour de la Banque centrale européenne */
export async function toEuro(currency: string, f: typeof fetch = fetch): Promise<number> { if (currency === 'EUR') return 1; const r = await f(`https://api.frankfurter.dev/v1/latest?base=${encodeURIComponent(currency)}&symbols=EUR`, { signal: AbortSignal.timeout(15_000) }); const v = r.ok ? Number((await r.json()).rates?.EUR) : 0; if (!(v > 0)) throw new Error('Cours de change illisible'); return v }
