import type { Project } from '../types.ts'
import { safeUrl } from './logic.ts'
import { local } from './local.ts'

export type Icon = NonNullable<Project['icon']>
const MONTH = 30 * 864e5
/** L'icône est à lire si elle manque, si l'adresse a changé, ou une fois par mois si le site change de logo */
export const iconDue = (p: Project, now = Date.now()) => { const u = safeUrl(p.url); return !!u && !p.by && (p.icon?.of !== u || now - +new Date(p.icon.at) > MONTH) }
/** Fond de l'icône : blanc, sauf si le dessin est lui-même clair et détouré */
export function backOf(px: Uint8ClampedArray): { clear: boolean; back: string } {
  let sum = 0, on = 0, off = 0; for (let i = 0; i < px.length; i += 4) { const a = px[i + 3]; if (a < 40) { off++; continue } on++; sum += .2126 * px[i] + .7152 * px[i + 1] + .0722 * px[i + 2] }
  const clear = off / Math.max(1, on + off) > .04; return { clear, back: clear && on && sum / on > 215 ? '#1D1D1F' : '#FFFFFF' }
}
/** Lit l'icône du site par le lanceur et la range en carré de 128 points, prête à s'afficher partout, même hors ligne */
export async function readIcon(url: string): Promise<Icon> {
  const of = safeUrl(url); if (!of) throw new Error('Ce projet n’a pas d’adresse de site'); const r = await local<{ type: string; data: string }>('icone', { url: of }), img = new Image(); img.src = `data:${r.type};base64,${r.data}`
  try { await img.decode() } catch { throw new Error('Icône illisible') }
  const N = 128, w = img.naturalWidth || N, h = img.naturalHeight || N, c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true })!; c.width = c.height = N; g.imageSmoothingQuality = 'high'
  const draw = (room: number) => { const k = Math.min(room / w, room / h); g.drawImage(img, (N - w * k) / 2, (N - h * k) / 2, w * k, h * k) }
  draw(N); const { clear, back } = backOf(g.getImageData(0, 0, N, N).data)
  // Une icône pleine remplit la case ; un dessin détouré ou minuscule garde de l'air autour
  g.clearRect(0, 0, N, N); g.fillStyle = back; g.fillRect(0, 0, N, N); draw(clear ? N * .76 : Math.max(w, h) < 33 ? N * .7 : N)
  return { of, src: c.toDataURL('image/png'), at: new Date().toISOString() }
}
