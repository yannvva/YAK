import { unescape } from '../../commun/entites.js'
/* Rend un mail agréable à lire : codes décodés, liens nommés, pied de page et historique mis de côté. */
export type Piece = string | { t: string; u: string }
export type Readable = { body: Piece[][]; /** ce que l'expéditeur colle partout : mentions, désinscription */ foot: Piece[][]; /** échange recopié dessous */ quote: string }
const URL_ = /https?:\/\/[^\s<>"'\])]+/, HISTORY = /^\s*(?:Le .{5,120}(?:a écrit\s*:|:\s*$)|On .{5,120}wrote:|-{2,}\s*(?:Message d.origine|Original Message|Forwarded message)|De\s?: .+)/m
const FOOT = /^(se d[ée]s(inscrire|abonner)|d[ée]sinscri|d[ée]sabonn|unsubscribe|g[ée]rer (mes|vos|les) (pr[ée]f|abonn)|modifier (mes|vos) pr[ée]f|politique de confidentialit|privacy policy|conditions (g[ée]n[ée]rales|d.utilisation)|terms of|centre d.aide|help cent|vous recevez (ce|cet)|you (are )?receiv|(cet? (e-?mail|message|courriel)) (vous )?(a [ée]t[ée]|est) envoy|si vous ne (souhaitez|voulez) plus|pour ne plus recevoir|mentions l[ée]gales|tous droits r[ée]serv|all rights reserved|this (e-?mail|message) was sent|ce (message|courriel|mail) (et|ainsi|est confidentiel)|©|\(c\) ?20\d\d)/i
const VIEW = /^(pour (afficher|voir) (ce|cet|le)|(voir|afficher|ouvrir|lire) (ce (message|mail|contenu)|cet e-?mail|la version|en ligne|dans (votre|le) navigateur|la mise en page)|si (ce|cet|vous ne|le message).{0,40}(affich|visualis|voyez)|view (this|in)|.{0,60}l.url suivante)/i
const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, '') } catch { return 'lien' } }
/** Adresse lisible : en entier si elle est courte, sinon le nom du site */
export const nameOfUrl = (u: string) => u.length <= 56 ? u.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '') : host(u)
function pieces(l: string): Piece[] {
  const out: Piece[] = [], put = (s: string) => { if (s) out.push(s) }, label = (s: string) => s.replace(/^[\s•*·|>-]+|[\s:|-]+$/g, '').trim(); let s = l
  const whole = s.match(/^(.{1,90}?)\s*[:\s]\s*[[<(]?\s*(https?:\/\/[^\s<>"'\])]+)\s*[\])>]?\s*$/); if (whole && !URL_.test(whole[1]) && label(whole[1])) { const b = s.match(/^\s*[-•*]\s+/); return [...(b ? ['• '] : []), { t: label(whole[1]), u: whole[2] }] }
  while (s) { const m = s.match(/\[([^\][]{1,120})\]\((https?:\/\/[^\s)]+)\)|[[<(]\s*(https?:\/\/[^\s<>"'\])]+)\s*[\])>]|(https?:\/\/[^\s<>"'\])]+)/); if (!m) { put(s); break } put(s.slice(0, m.index)); const u = (m[2] ?? m[3] ?? m[4]).replace(/[.,;:!?]+$/, ''); out.push({ t: m[1]?.trim() || nameOfUrl(u), u }); s = s.slice(m.index! + m[0].length); if (m[4] && m[4] !== u) s = m[4].slice(u.length) + s }
  return out
}
export function readable(text: string): Readable {
  const t = unescape(text).replace(/[\u200b-\u200f\u2060\u034f\ufeff\u00ad\ufffc]/g, '').replace(/\[(?:image|cid|logo)\s*:?[^\]]*\]/gi, '').replace(/\r/g, ''), h = t.search(HISTORY), own = h > 0 ? t.slice(0, h) : t, quote = h > 0 ? t.slice(h).trim() : ''
  // Une adresse seule sur sa ligne appartient au texte juste au-dessus
  const raw = own.split('\n').map(l => l.replace(/[ \t\u00a0]+/g, ' ').trim()), L: string[] = []
  for (const l of raw) { const alone = /^[[<(]?\s*https?:\/\/\S+\s*[\])>]?$/.test(l); let k = L.length - 1; while (alone && k >= 0 && !L[k]) k--; if (alone && k >= 0 && !URL_.test(L[k]) && L[k].length < 80 && !/[.!?]$/.test(L[k])) { L.length = k + 1; L[k] = `${L[k]} ${l}` } else if (l || L.at(-1)) L.push(l) }
  while (L.length && !L.at(-1)) L.pop(); while (L.length && !L[0]) L.shift()
  const top: string[] = [], keep = L.filter((l, i) => { if (!VIEW.test(l.replace(/^\W+/, '')) || l.replace(URL_, '').length > 150) return true; if (i < 6 || i > L.length - 12) { if (URL_.test(l)) top.push(l); return false } return true })
  const from = Math.max(1, Math.floor(keep.length * .2)); let cut = keep.findIndex((l, i) => i >= from && FOOT.test(l.replace(/^[^\p{L}©(]+/u, ''))); if (cut < 0) cut = keep.length
  // Juste avant : l'adresse postale et les liens vers les réseaux font partie du pied
  while (cut > from && cut < keep.length && (!keep[cut - 1] || /^(facebook|instagram|linkedin|twitter|x|youtube|tiktok|pinterest)\b.{0,12}(http|$)/i.test(keep[cut - 1]) || /\b\d{5}\b/.test(keep[cut - 1]) && keep[cut - 1].length < 120)) cut--
  const show = (l: string[]) => l.map(pieces).filter((x, i, a) => x.length || a[i - 1]?.length)
  return { body: show(keep.slice(0, cut)), foot: show([...keep.slice(cut), ...top]), quote }
}
/** Date comme dans une messagerie : l'heure aujourd'hui, puis le jour, puis la date */
export function mailTime(at: string, now = new Date()): string { const d = new Date(at), D = (x: Date) => Math.floor((+x - x.getTimezoneOffset() * 6e4) / 864e5), n = D(now) - D(d); return n <= 0 ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : n === 1 ? 'hier' : n < 7 ? d.toLocaleDateString('fr-FR', { weekday: 'long' }) : d.getFullYear() === now.getFullYear() || n < 180 ? d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short' }) : d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' }) }
/** Groupe d'une date dans la liste */
export function dayGroup(at: string, now = new Date()): string { const D = (x: Date) => Math.floor((+x - x.getTimezoneOffset() * 6e4) / 864e5), n = D(now) - D(new Date(at)); return n <= 0 ? 'Aujourd’hui' : n === 1 ? 'Hier' : n < 7 ? '7 derniers jours' : n < 31 ? '30 derniers jours' : 'Plus ancien' }
export const hue = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return h }
