import type { Item } from '../types.ts'
import { addDays } from './logic.ts'
/* Abonnés : lecture d'un nombre, relevés datés, gains sur une période */
const S = '[\\s\\u00a0\\u202f]', N = `\\d{1,3}(?:[.,\\s\\u00a0\\u202f]\\d{3})+|\\d+(?:[.,]\\d+)?`, W = '(?:followers?|abonnés|abonnes|abonn[ée]s?|subscribers?|suivi par|personnes suivent)', RE = new RegExp(`(${N})${S}*(k|m|mille|millions?|mio|md)?${S}*(?:de${S}+|d['’])?${W}`, 'i')
const num = (t: string, u = '') => { const big = /^(k|mille)$/i.test(u) ? 1e3 : /^(m|millions?|mio)$/i.test(u) ? 1e6 : 0, x = t.replace(/[\s\u00a0\u202f]/g, ''); return big ? Math.round(Number(x.replace(',', '.')) * big) : /^\d{1,3}([.,]\d{3})+$/.test(x) ? Number(x.replace(/[.,]/g, '')) : Math.round(Number(x.replace(',', '.'))) }
/** Nombre d'abonnés dans un texte copié : « 1 234 abonnés », « 12,3 k followers ». Le nombre exact, s'il est écrit devant l'arrondi, gagne. */
export function parseFans(text: string): { n: number; about: boolean } | null {
  const m = text.match(RE); if (!m) return null; const n = num(m[1], m[2]); if (!Number.isSafeInteger(n) || n < 0 || n > 2e9) return null
  const w = m[2] && text.slice(0, m.index).match(new RegExp(`(${N})${S}*$`)), e = w ? num(w[1]) : 0; return e && Math.abs(e - n) <= n * .06 ? { n: e, about: false } : { n, about: !!m[2] }
}
export const MARK = 'YAK-ABONNES'
/** Favori à cliquer sur ta page de profil : il copie l'adresse et le nombre affiché, rien d'autre */
export const BOOKMARK = `javascript:(()=>{const a=[...document.querySelectorAll('a[href*="follower"],a[href*="abonn"],[data-e2e="followers-count"],header li,[class*="follow"],[class*="subscriber"]')].map(e=>((e.querySelector('[title]')||e).title||'')+' '+e.innerText),m=document.querySelector('meta[property="og:description"],meta[name="description"]'),e=document.querySelector('[data-e2e="followers-count"]'),t=((e?e.innerText+' followers | ':'')+a.join(' | ')+' | '+(m?m.content:'')).replace(/\\s+/g,' ').slice(0,1500);navigator.clipboard.writeText('${MARK} '+location.href.split('?')[0]+' '+t).then(()=>alert('Relevé copié. Reviens dans YAK.'),()=>prompt('Copie ce texte, puis reviens dans YAK',t))})()`
/** Texte du favori : le compte vient de l'adresse, le nombre de la page */
export function fromMark(text: string): { url: string; n: number; about: boolean } | null { const m = text.match(new RegExp(`^${MARK} (https?://\\S+) ([\\s\\S]*)$`)); const f = m && parseFans(m[2]); return m && f ? { url: m[1], ...f } : null }
export type Log = [string, number][]
/** Un relevé par jour ; la fiche garde deux ans */
export function reading(i: Pick<Item, 'fans' | 'fansWas' | 'log'>, n: number, day: string): Partial<Item> { const old: Log = i.log ?? [], l: Log = [...old.filter(x => x[0] !== day), [day, n] as [string, number]].sort((a, b) => a[0].localeCompare(b[0])).slice(-730); return { fans: n, fansWas: n === i.fans ? i.fansWas : i.fans, log: l } }
/** Gain sur la période. Sans relevé assez ancien, on part du premier et on le dit. */
export function gain(i: Pick<Item, 'fans' | 'log'> | undefined, days: number, now: string): { n: number; from: string; short: boolean } | null { const l = i?.log ?? []; if (l.length < 2 || i?.fans === undefined) return null; const to = addDays(now, -days), base = l.filter(x => x[0] <= to).at(-1), b = base ?? l[0]; return b[0] === l.at(-1)![0] ? null : { n: i.fans - b[1], from: b[0], short: !base } }
/** Total jour par jour, tous comptes confondus : un compte sans relevé ce jour garde le précédent */
export function curve(items: Item[], days: number, now: string): Log { const l = items.filter(i => i.log?.length), out: Log = []; for (let k = days; k >= 0; k--) { const d = addDays(now, -k), v = l.map(i => i.log!.filter(x => x[0] <= d).at(-1)?.[1] ?? i.log![0][1]); if (l.some(i => i.log![0][0] <= d)) out.push([d, v.reduce((a, b) => a + b, 0)]) } return out }
