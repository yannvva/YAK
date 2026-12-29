import type { VideoTpl } from '../types.ts'
import type { WebEvent } from './web.ts'
import { addDays, parse } from './logic.ts'
import { fold } from './quick.ts'

/*
 * Vidéos d'événements montées dans le navigateur : aucune IA, aucun service extérieur.
 * Chaque image dépend seulement du temps : l'aperçu et le fichier sont identiques.
 */
export const SIZES: Record<VideoTpl['size'], [number, number, string]> = { '9:16': [1080, 1920, 'Vertical : Reels, TikTok, Shorts'], '4:5': [1080, 1350, 'Portrait : fil Instagram'], '1:1': [1080, 1080, 'Carré : Facebook, LinkedIn'], '16:9': [1920, 1080, 'Large : YouTube, écran'] }
export const LOOKS: Record<VideoTpl['look'], string> = { affiche: 'Affiche, image en plein écran', carte: 'Carte sur fond de couleur', liste: 'Liste, tout sur un écran' }
export const FONTS: Record<VideoTpl['font'], [string, string]> = { moderne: ['Moderne', "'Inter Variable',system-ui,sans-serif"], forte: ['Forte', "'Arial Black','Inter Variable',sans-serif"], elegante: ['Élégante', "Georgia,'Times New Roman',serif"] }
export const SPANS2: Record<VideoTpl['span'], string> = { weekend: 'Ce week-end', 7: 'Les 7 prochains jours', 30: 'Les 30 prochains jours', tout: 'Tout ce qui arrive' }
export const BASE: VideoTpl = { look: 'affiche', size: '9:16', bg: '#14110F', ink: '#FFFFFF', accent: '#F26A0A', font: 'moderne', title: 'Que faire ce week-end ?', sub: '{dates}', end: 'Toutes les dates en ligne', link: '', count: 6, sec: 3, span: 'weekend', show: { image: true, date: true, place: true, price: true }, logo: true }
const dl = (d: string, o: Intl.DateTimeFormatOptions) => parse(d).toLocaleDateString('fr-FR', o).replace(/^1 /, '1er ')
/** Du vendredi au dimanche ; un samedi ou un dimanche, ce qu'il en reste */
export function windowOf(span: VideoTpl['span'], now: string): [string, string] { const w = (parse(now).getDay() + 6) % 7; return span === 'weekend' ? [w >= 4 ? now : addDays(now, 4 - w), addDays(now, 6 - w)] : span === 'tout' ? [now, addDays(now, 3650)] : [now, addDays(now, +span)] }
/** Les événements de la vidéo : dans la période, sans répétition de lieu quand on peut, les plus proches d'abord */
export function choose(l: WebEvent[], t: VideoTpl, now: string): WebEvent[] {
  const [a, b] = windowOf(t.span, now), city = fold(t.city ?? '').trim(), ok = l.filter(e => !e.off && (e.end ?? e.d) >= a && e.d <= b && (!t.free || e.price === 0) && (!city || fold(`${e.city ?? ''} ${e.place ?? ''}`).includes(city)))
  const rank = (e: WebEvent) => (t.show.image && t.look !== 'liste' && e.img ? 0 : 4) + (e.d >= a ? 0 : 1) + (e.place ? 0 : 1), s = [...ok].sort((x, y) => rank(x) - rank(y) || x.d.localeCompare(y.d)), seen = new Set<string>(), one: WebEvent[] = [], more: WebEvent[] = []
  for (const e of s) { const k = fold(e.place ?? e.title); if (seen.has(k)) more.push(e); else { seen.add(k); one.push(e) } } return [...one, ...more].slice(0, t.count).sort((x, y) => (x.d < a ? a : x.d).localeCompare(y.d < a ? a : y.d) || (x.t ?? '').localeCompare(y.t ?? ''))
}
export const fill = (s: string, l: WebEvent[], t: VideoTpl, now: string) => { const [a, b] = windowOf(t.span, now), z = t.span === 'tout' ? l.at(-1)?.d ?? a : b; return s.replaceAll('{dates}', a === z ? dl(a, { weekday: 'long', day: 'numeric', month: 'long' }) : a.slice(0, 7) === z.slice(0, 7) ? `Du ${dl(a, { day: 'numeric' }).replace(/^1$/, '1er')} au ${dl(z, { day: 'numeric', month: 'long' })}` : `Du ${dl(a, { day: 'numeric', month: 'long' })} au ${dl(z, { day: 'numeric', month: 'long' })}`).replaceAll('{ville}', t.city?.trim() || 'France').replaceAll('{nombre}', String(l.length)).replaceAll('{mois}', dl(a, { month: 'long' })) }
/** Jour mis en avant : le premier à venir, ou le dernier quand c'est déjà commencé */
const dayOf = (e: WebEvent, now: string) => e.d >= now ? e.d : e.end ?? now
export const dateLine = (e: WebEvent, now: string) => e.end && e.d <= now ? `Jusqu’au ${dl(e.end, { day: 'numeric', month: 'long' })}` : e.end ? `Du ${dl(e.d, { day: 'numeric', month: e.d.slice(0, 7) === e.end.slice(0, 7) ? undefined : 'short' })} au ${dl(e.end, { day: 'numeric', month: 'short' })}` : cap(dl(e.d, { weekday: 'long', day: 'numeric', month: 'long' })) + (e.t ? `, ${e.t.replace(':', ' h ').replace(' h 00', ' h')}` : '')
const cap = (s: string) => s.replace(/^./, c => c.toUpperCase()), cost = (e: WebEvent) => e.price === undefined ? '' : e.price === 0 ? 'Gratuit' : `${e.price.toLocaleString('fr-FR')} €`
/** Texte à coller sous la vidéo */
export const captionOf = (l: WebEvent[], t: VideoTpl, now: string) => [fill(t.title, l, t, now), '', ...l.map(e => `${e.title}\n${[dateLine(e, now), e.place, cost(e)].filter(Boolean).join(', ')}`).flatMap(x => [x, '']), fill(t.end, l, t, now), t.link ? t.link : ''].join('\n').replace(/\n{3,}/g, '\n\n').trim()

const INTRO = 2.2, OUTRO = 2.6, PER = 5
export type Movie = { tpl: VideoTpl; list: WebEvent[]; now: string; images: Map<string, ImageBitmap | HTMLImageElement>; logo?: ImageBitmap | HTMLImageElement }
const pagesOf = (m: Movie) => m.tpl.look === 'liste' ? Math.max(1, Math.ceil(m.list.length / PER)) : m.list.length, secOf = (m: Movie) => m.tpl.look === 'liste' ? Math.max(4, m.tpl.sec * 1.6) : m.tpl.sec
export const lengthOf = (m: Movie) => INTRO + pagesOf(m) * secOf(m) + OUTRO
const ease = (x: number) => { const t = Math.min(1, Math.max(0, x)); return 1 - (1 - t) ** 3 }, lum = (h: string) => { const c = [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255).map(v => v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4); return .2126 * c[0] + .7152 * c[1] + .0722 * c[2] }
/** Noir ou blanc, le plus lisible sur cette couleur */
export const onColor = (h: string) => (lum(h) + .05) / .05 > 1.05 / (lum(h) + .05) ? '#0B0B0F' : '#FFFFFF'
const mix = (a: string, b: string, k: number) => '#' + [1, 3, 5].map(i => Math.round(parseInt(a.slice(i, i + 2), 16) * (1 - k) + parseInt(b.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('')
type C = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D
/** Coupe un texte en lignes et réduit la taille tant qu'il ne tient pas : jamais de texte hors cadre */
function fit(g: C, s: string, w: number, size: number, max: number, font: (n: number) => string): { lines: string[]; size: number } {
  s = s.replace(/ ([?!:;»€%])/g, '\u00a0$1').replace(/« /g, '«\u00a0'); for (let n = size; ; n = Math.floor(n * .92)) {
    g.font = font(n); const lines: string[] = []; let l = '', wide = false
    for (const x of s.split(/[ \n\t]+/).filter(Boolean)) { const y = l ? l + ' ' + x : x; if (g.measureText(y).width <= w) l = y; else { if (l) lines.push(l); l = x; if (g.measureText(x).width > w) wide = true } } if (l) lines.push(l)
    if (lines.length <= max && !wide || n < size * .45) { const cut = lines.slice(0, max).map(x => { while (g.measureText(x).width > w && x.length > 2) x = x.slice(0, -2).trimEnd() + '…'; return x }); if (lines.length > max) cut[max - 1] = cut[max - 1].replace(/…?$/, '').replace(/\s*\S{0,2}$/, '') + '…'; return { lines: cut, size: n } }
  }
}
function cover(g: C, i: ImageBitmap | HTMLImageElement, x: number, y: number, w: number, h: number, zoom = 1) { const iw = i.width, ih = i.height, k = Math.max(w / iw, h / ih) * zoom, sw = w / k, sh = h / k; g.drawImage(i, (iw - sw) / 2, (ih - sh) * .4, sw, sh, x, y, w, h) }
const box = (g: C, x: number, y: number, w: number, h: number, r: number) => { g.beginPath(); g.roundRect(x, y, w, h, r) }
function backdrop(g: C, m: Movie, W: number, H: number, t: number, i = 0) {
  const { bg, accent } = m.tpl; g.fillStyle = bg; g.fillRect(0, 0, W, H); const R = Math.max(W, H)
  for (const [x, y, r, k] of [[.12 + .1 * Math.sin(t * .5 + i), .16, .62, .55], [.95, .5 + .08 * Math.cos(t * .4 + i * 2), .5, .3], [.3, 1.02, .55, .42]] as const) { const q = g.createRadialGradient(W * x, H * y, 0, W * x, H * y, R * r); q.addColorStop(0, mix(bg, accent, k)); q.addColorStop(1, mix(bg, accent, 0) + '00'); g.fillStyle = q; g.fillRect(0, 0, W, H) }
}
/** Dessine l'instant t de la vidéo */
export function draw(g: C, m: Movie, t: number, W: number, H: number) {
  const { tpl } = m, F = FONTS[tpl.font][1], heavy = tpl.font === 'elegante' ? 700 : 800, big = (n: number) => `${heavy} ${n}px ${F}`, mid = (n: number) => `600 ${n}px ${F}`, U = Math.min(W, H) / 1080, tall = H / W > 1.4, pad = 84 * U, top = tall ? H * .115 : pad, foot = tall ? H * .17 : pad * 1.1, sec = secOf(m), n = pagesOf(m), total = lengthOf(m), ink = tpl.ink, on = onColor(tpl.accent)
  g.textBaseline = 'alphabetic'; g.textAlign = 'left'; g.globalAlpha = 1
  const badge = (img: NonNullable<Movie['logo']>, x: number, y: number, s: number) => { g.save(); box(g, x, y, s, s, s * .24); g.fillStyle = '#fff'; g.fill(); g.clip(); const k = Math.min(s / img.width, s / img.height) * .86, w = img.width * k, h = img.height * k; g.drawImage(img, x + (s - w) / 2, y + (s - h) / 2, w, h); g.restore() }
  const text = (lines: string[], x: number, y: number, size: number, lh = 1.1) => { lines.forEach((l, i) => g.fillText(l, x, y + i * size * lh)); return y + lines.length * size * lh }
  const intro = (a: number) => {
    backdrop(g, m, W, H, t); const f = fit(g, fill(tpl.title, m.list, tpl, m.now), W - pad * 2, 138 * U, 5, big), s = tpl.sub ? fit(g, fill(tpl.sub, m.list, tpl, m.now), W - pad * 2, 54 * U, 2, mid) : null, hgt = f.lines.length * f.size * 1.06 + (s ? s.lines.length * s.size * 1.2 + 34 * U : 0); let y = (H - hgt) / 2 + f.size * .8
    if (tpl.logo && m.logo) { g.globalAlpha = ease(a / .5); badge(m.logo, pad, Math.max(top * .7, y - f.size - 190 * U), 132 * U); g.globalAlpha = 1 }
    g.fillStyle = ink; g.font = big(f.size); f.lines.forEach((l, i) => { const k = ease((a - .08 * i) / .55); g.globalAlpha = k; g.fillText(l, pad, y + i * f.size * 1.06 + (1 - k) * 70 * U) }); y += (f.lines.length - 1) * f.size * 1.06 + 34 * U
    if (s) { const k = ease((a - .4) / .5); g.globalAlpha = k; g.fillStyle = tpl.accent; g.fillRect(pad, y, 110 * U * k, 10 * U); g.fillStyle = ink; g.font = mid(s.size); text(s.lines, pad, y + 26 * U + s.size, s.size, 1.2) } g.globalAlpha = 1
  }
  const outro = (a: number) => {
    backdrop(g, m, W, H, t, 3); const f = fit(g, fill(tpl.end, m.list, tpl, m.now), W - pad * 2, 104 * U, 4, big), k = ease(a / .5), link = tpl.link?.trim().replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, ''); g.globalAlpha = k; let y = H / 2 - f.lines.length * f.size * .5 + (1 - k) * 60 * U
    if (tpl.logo && m.logo) badge(m.logo, (W - 170 * U) / 2, y - 260 * U, 170 * U); g.textAlign = 'center'; g.fillStyle = ink; g.font = big(f.size); y = text(f.lines, W / 2, y + f.size * .8, f.size, 1.08)
    if (link) { const z = fit(g, link, W - pad * 3, 52 * U, 1, mid); g.font = mid(z.size); const w = g.measureText(z.lines[0]).width + 88 * U, h = 108 * U, s = 1 + .025 * Math.sin(a * 5); g.save(); g.translate(W / 2, y + 40 * U + h / 2); g.scale(s, s); box(g, -w / 2, -h / 2, w, h, h / 2); g.fillStyle = tpl.accent; g.fill(); g.fillStyle = on; g.textBaseline = 'middle'; g.fillText(z.lines[0], 0, 3 * U); g.restore() } g.textAlign = 'left'; g.globalAlpha = 1
  }
  const pill = (s: string, x: number, y: number, bg: string, fg: string, size = 40 * U) => { g.font = mid(size); const w = Math.min(g.measureText(s).width + size * 1.3, W - pad * 2), h = size * 1.85; box(g, x, y, w, h, h / 2); g.fillStyle = bg; g.fill(); g.fillStyle = fg; g.textBaseline = 'middle'; g.fillText(s, x + size * .65, y + h / 2 + size * .05, w - size * 1.3); g.textBaseline = 'alphabetic'; return w }
  const poster = (e: WebEvent, i: number, a: number) => {
    const im = tpl.show.image ? m.images.get(e.img ?? '') : undefined, card = tpl.look === 'carte', wide = W > H, k = ease((a - .12) / .5)
    if (card || !im) backdrop(g, m, W, H, t, i); if (im && !card) { cover(g, im, 0, 0, W, H, 1.02 + .07 * a / sec); const q = g.createLinearGradient(0, H * .2, 0, H); q.addColorStop(0, 'rgba(8,8,12,0)'); q.addColorStop(.42, 'rgba(8,8,12,.55)'); q.addColorStop(1, 'rgba(8,8,12,.93)'); g.fillStyle = q; g.fillRect(0, 0, W, H); const p = g.createLinearGradient(0, 0, 0, H * .18); p.addColorStop(0, 'rgba(8,8,12,.55)'); p.addColorStop(1, 'rgba(8,8,12,0)'); g.fillStyle = p; g.fillRect(0, 0, W, H * .18) }
    let x = pad, w = W - pad * 2, bottom = H - foot, tc = im && !card ? '#FFFFFF' : ink, maxL = tall ? 4 : 3, base = 100
    if (card) { const px = pad * .7, cw = W - px * 2, ct = top + 40 * U, ch = H - foot - ct; g.save(); g.translate(0, (1 - k) * 90 * U); g.globalAlpha = k; g.shadowColor = 'rgba(0,0,0,.35)'; g.shadowBlur = 70 * U; g.shadowOffsetY = 26 * U; box(g, px, ct, cw, ch, 64 * U); g.fillStyle = '#FFFFFF'; g.fill(); g.shadowColor = 'transparent'; const iw = wide ? cw * .5 : cw, ih = wide ? ch : ch * (tall ? .56 : .5)
      g.save(); box(g, px, ct, cw, ch, 64 * U); g.clip(); if (im) cover(g, im, px, ct, iw, ih, 1.02 + .06 * a / sec); else { const q = g.createLinearGradient(px, ct, px + iw, ct + ih); q.addColorStop(0, tpl.accent); q.addColorStop(1, mix(tpl.accent, tpl.bg, .55)); g.fillStyle = q; g.fillRect(px, ct, iw, ih); g.fillStyle = on; g.globalAlpha = .95 * k; g.font = big(ih * .5); g.textAlign = 'center'; g.fillText(String(+dayOf(e, m.now).slice(8)), px + iw / 2, ct + ih * .62); g.font = mid(ih * .11); g.fillText(dl(dayOf(e, m.now), { month: 'long' }), px + iw / 2, ct + ih * .8); g.textAlign = 'left'; g.globalAlpha = k } g.restore()
      x = px + (wide ? iw : 0) + 56 * U; w = cw - (wide ? iw : 0) - 112 * U; bottom = ct + ch - 56 * U; tc = '#101014'; base = 78; maxL = wide ? 4 : 3 }
    else if (!im) { g.globalAlpha = .16 * k; g.fillStyle = tpl.accent; g.font = big(H * .34); g.textAlign = 'right'; g.fillText(String(+dayOf(e, m.now).slice(8)), W - pad * .6, top + H * .3); g.textAlign = 'left'; g.globalAlpha = 1 }
    // Du bas vers le haut : prix, lieu, titre, date
    const line = (d: number) => { const q = ease((a - d) / .5); g.globalAlpha = q; return (1 - q) * 50 * U }; let y = bottom; const pr = tpl.show.price ? cost(e) : '', pl = tpl.show.place && e.place ? fit(g, e.place, w, 44 * U, 2, mid) : null, ti = fit(g, e.title, w, base * U, maxL, big)
    if (pr) { const o = line(.42), s = 40 * U; pill(pr, x, y - s * 1.85 + o, card ? mix('#FFFFFF', tpl.accent, .16) : 'rgba(255,255,255,.2)', card ? '#101014' : tc, s); y -= s * 1.85 + 28 * U }
    if (pl) { const o = line(.34); g.fillStyle = tc; g.globalAlpha *= .86; g.font = mid(pl.size); const h = pl.lines.length * pl.size * 1.25; text(pl.lines, x, y - h + pl.size + o, pl.size, 1.25); y -= h + 22 * U }
    const h = ti.lines.length * ti.size * 1.08, o = line(.22); g.fillStyle = tc; g.font = big(ti.size); text(ti.lines, x, y - h + ti.size * .86 + o, ti.size, 1.08); y -= h + 26 * U
    if (tpl.show.date) { const o2 = line(.12), s = 42 * U; g.font = mid(s); pill(dateLine(e, m.now), x, y - s * 1.85 + o2, tpl.accent, on, s) } if (card) g.restore(); g.globalAlpha = 1
  }
  const page = (i: number, a: number) => {
    backdrop(g, m, W, H, t, i); const l = m.list.slice(i * PER, i * PER + PER), head = fit(g, fill(tpl.title, m.list, tpl, m.now), W - pad * 2, 66 * U, 2, big); g.fillStyle = ink; g.font = big(head.size); let y = text(head.lines, pad, top + 60 * U + head.size, head.size, 1.08) + 8 * U; const room = (H - foot - y) / Math.max(l.length, tall ? 4 : 3), rh = Math.min(room, 260 * U), gap = 20 * U
    l.forEach((e, j) => { const k = ease((a - .1 - j * .12) / .5), Y = y + j * rh + (1 - k) * 60 * U, h = rh - gap, D = dayOf(e, m.now); g.globalAlpha = k; box(g, pad * .7, Y, W - pad * 1.4, h, 38 * U); g.fillStyle = mix(tpl.bg, ink, .1); g.fill(); const s = h - 28 * U; box(g, pad * .7 + 14 * U, Y + 14 * U, s, s, 28 * U); g.fillStyle = tpl.accent; g.fill(); g.fillStyle = on; g.textAlign = 'center'; const cx = pad * .7 + 14 * U + s / 2; g.font = big(s * .48); g.fillText(String(+D.slice(8)), cx, Y + 14 * U + s * .56); g.font = mid(s * .19); g.fillText(dl(D, { month: 'short' }), cx, Y + 14 * U + s * .82); g.textAlign = 'left'
      const x = pad * .7 + s + 48 * U, w = W - pad * .7 - x - 24 * U, ti = fit(g, e.title, w, Math.min(50 * U, h * .27), 2, big), sub = [tpl.show.date && e.t?.replace(':', ' h ').replace(' h 00', ' h'), tpl.show.place && (e.city ?? e.place), tpl.show.price && cost(e)].filter(Boolean).join(', '), z = sub ? fit(g, sub, w, 36 * U, 1, mid) : null, hh = ti.lines.length * ti.size * 1.1 + (z ? z.size * 1.35 : 0); let yy = Y + (h - hh) / 2 + ti.size * .86; g.fillStyle = ink; g.font = big(ti.size); yy = text(ti.lines, x, yy, ti.size, 1.1); if (z) { g.globalAlpha = k * .8; g.font = mid(z.size); g.fillText(z.lines[0], x, yy + z.size * .3) } g.globalAlpha = 1 })
  }
  const scene = (s: number, a: number) => s === 0 ? intro(a) : s > n ? outro(a) : tpl.look === 'liste' ? page(s - 1, a) : poster(m.list[s - 1], s - 1, a), start = (s: number) => s === 0 ? 0 : INTRO + (Math.min(s, n + 1) - 1) * sec, cur = t < INTRO ? 0 : t >= INTRO + n * sec ? n + 1 : 1 + Math.floor((t - INTRO) / sec), age = t - start(cur), X = .38
  // Passage d'une scène à l'autre : la nouvelle glisse par-dessus l'ancienne
  if (cur > 0 && age < X) { scene(cur - 1, start(cur) - start(cur - 1) + age); const k = ease(age / X); g.save(); g.beginPath(); g.rect(0, H * (1 - k), W, H * k); g.clip(); g.translate(0, H * (1 - k) * .35); scene(cur, age); g.restore() } else scene(cur, age)
  if (cur > 0 && cur <= n && n > 1) { const gp = 10 * U, bw = (W - pad * 1.4 - gp * (n - 1)) / n, by = tall ? H * .06 : 34 * U; for (let i = 0; i < n; i++) { const f = i + 1 < cur ? 1 : i + 1 > cur ? 0 : Math.min(1, age / sec); box(g, pad * .7 + i * (bw + gp), by, bw, 8 * U, 4 * U); g.fillStyle = 'rgba(255,255,255,.35)'; g.fill(); if (f) { box(g, pad * .7 + i * (bw + gp), by, Math.max(8 * U, bw * f), 8 * U, 4 * U); g.fillStyle = '#fff'; g.fill() } } }
  if (t > total - .3) { g.globalAlpha = Math.min(1, (t - total + .3) / .3); g.fillStyle = tpl.bg; g.fillRect(0, 0, W, H); g.globalAlpha = 1 }
}
export async function readyFonts(t: VideoTpl) { try { await Promise.all([document.fonts.load(`800 80px ${FONTS[t.font][1]}`), document.fonts.load(`600 40px ${FONTS[t.font][1]}`)]) } catch { /* police de l'ordinateur */ } }
export type Film = { blob: Blob; ext: 'mp4' | 'webm'; sec: number; w: number; h: number; codec: string }
/** Monte le fichier, image par image. MP4 H.264 quand l'ordinateur sait le faire, sinon WebM. */
export async function film(m: Movie, o: { signal?: AbortSignal; progress?(p: number): void; music?: ArrayBuffer; fps?: number } = {}): Promise<Film> {
  if (!('VideoEncoder' in globalThis)) throw new Error('Ce navigateur ne sait pas créer de vidéo. Ouvre YAK dans Chrome ou Edge.')
  const M = await import('mediabunny'), [w, h] = SIZES[m.tpl.size], fps = o.fps ?? 30, sec = lengthOf(m), total = Math.round(sec * fps), cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d', { alpha: false })!; await readyFonts(m.tpl)
  const avc = await M.getFirstEncodableVideoCodec(['avc'], { width: w, height: h, bitrate: 9e6 }), codec = avc ?? await M.getFirstEncodableVideoCodec(['vp9', 'av1', 'vp8'], { width: w, height: h, bitrate: 9e6 }); if (!codec) throw new Error('Ce navigateur ne sait pas créer de vidéo. Ouvre YAK dans Chrome ou Edge.')
  const target = new M.BufferTarget(), out = new M.Output({ format: avc ? new M.Mp4OutputFormat({ fastStart: 'in-memory' }) : new M.WebMOutputFormat(), target }), src = new M.CanvasSource(cv, { codec, bitrate: 9e6, keyFrameInterval: 2 }); out.addVideoTrack(src, { frameRate: fps })
  let sound: { add(): Promise<void> } | undefined; if (o.music) { const a = await M.getFirstEncodableAudioCodec(avc ? ['aac', 'mp3', 'opus'] : ['opus', 'vorbis'], { numberOfChannels: 2, sampleRate: 48000 }).catch(() => null); if (a) { const buf = await soundtrack(o.music, sec), s = new M.AudioBufferSource({ codec: a, bitrate: 160_000 }); out.addAudioTrack(s); sound = { add: () => s.add(buf) } } }
  try {
    await out.start(); await sound?.add()
    for (let i = 0; i < total; i++) { o.signal?.throwIfAborted(); draw(g, m, i / fps, w, h); await src.add(i / fps, 1 / fps); if (i % 6 === 0) { o.progress?.(i / total); await new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => r(0); c.port2.postMessage(0) }) } }
    await out.finalize()
  } catch (e) { await out.cancel().catch(() => {}); throw o.signal?.aborted ? new Error('Arrêté') : e }
  if (!target.buffer?.byteLength) throw new Error('La vidéo est vide. Relance le montage.'); o.progress?.(1); return { blob: new Blob([target.buffer], { type: avc ? 'video/mp4' : 'video/webm' }), ext: avc ? 'mp4' : 'webm', sec, w, h, codec }
}
/** Ta musique, coupée ou répétée à la bonne durée, avec un fondu au début et à la fin */
async function soundtrack(data: ArrayBuffer, sec: number) {
  const c = new OfflineAudioContext(2, Math.ceil(sec * 48000), 48000), b = await c.decodeAudioData(data.slice(0)).catch(() => { throw new Error('Ce fichier audio n’est pas lisible. Choisis un MP3, un M4A ou un WAV.') }), s = c.createBufferSource(), v = c.createGain(); s.buffer = b; s.loop = b.duration < sec; v.gain.setValueAtTime(0, 0); v.gain.linearRampToValueAtTime(.9, .4); v.gain.setValueAtTime(.9, Math.max(.5, sec - 1.4)); v.gain.linearRampToValueAtTime(0, sec); s.connect(v).connect(c.destination); s.start(); return c.startRendering()
}
