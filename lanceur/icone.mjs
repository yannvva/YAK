/** Trouve la vraie icône d'un site : celles qu'il déclare, son manifeste, puis les adresses habituelles */
const dec = s => s.replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&amp;/g, '&')
const attr = (t, k) => { const m = t.match(new RegExp(`(?:^|\\s)${k}\\s*=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i')); return m ? dec(m[1] ?? m[2] ?? m[3] ?? '') : '' }
const side = s => /any/i.test(s ?? '') ? 512 : Math.max(0, ...[...String(s ?? '').matchAll(/(\d+)\s*x\s*\d+/gi)].map(m => +m[1]))
const MAX = 1_500_000
/** Le contenu décide, jamais le type annoncé : beaucoup de sites renvoient leur page d'accueil à la place d'une icône */
export function sniff(b) {
  const h = b.subarray(0, 16), t = b.subarray(0, 600).toString('latin1').replace(/^\u00ef\u00bb\u00bf/, '').trimStart()
  return h[0] === 0x89 && h[1] === 0x50 ? 'image/png' : h[0] === 0xff && h[1] === 0xd8 ? 'image/jpeg' : t.startsWith('GIF8') ? 'image/gif' : t.startsWith('RIFF') && t.slice(8, 12) === 'WEBP' ? 'image/webp' : h[0] === 0 && h[1] === 0 && h[2] === 1 && h[3] === 0 ? 'image/x-icon' : t.slice(4, 12) === 'ftypavif' ? 'image/avif' : /^(<\?xml[\s\S]*?\?>\s*|<!--[\s\S]*?-->\s*|<!doctype svg[^>]*>\s*)*<svg[\s>]/i.test(t) ? 'image/svg+xml' : ''
}
/** Icônes déclarées, de la meilleure à la moins bonne : assez grande d'abord, dessin vectoriel ensuite */
export function listed(html, base) {
  const h = html.replace(/<!--[\s\S]*?-->/g, ''), b = h.match(/<base\b[^>]*>/i)?.[0], root = (() => { try { return new URL(attr(b ?? '', 'href') || base, base).href } catch { return base } })(), abs = x => { try { return new URL(x, root).href } catch { return '' } }, out = []
  let manifest = ''
  for (const [t] of h.matchAll(/<link\b[^>]*>/gi)) {
    const rel = attr(t, 'rel').toLowerCase().split(/\s+/), href = attr(t, 'href'); if (!href) continue
    if (rel.includes('manifest')) { manifest = abs(href); continue }
    const apple = rel.some(x => x.startsWith('apple-touch-icon')); if (!apple && !rel.includes('icon')) continue
    if (/dark/i.test(attr(t, 'media'))) continue // version pour onglet sombre, illisible sur fond clair
    const svg = /svg/i.test(attr(t, 'type')) || /\.svg(\?|$)|^data:image\/svg/i.test(href); out.push({ url: abs(href), size: svg ? 512 : side(attr(t, 'sizes')) || (apple ? 180 : 32) })
  }
  return { manifest, icons: rank(out) }
}
const rank = l => { const seen = new Set(); return l.filter(x => x.url && !seen.has(x.url) && seen.add(x.url)).sort((a, b) => Math.min(b.size, 512) - Math.min(a.size, 512)) }
/** go(url) lit une adresse publique en suivant les redirections ; may dit si le site accepte la lecture de sa page */
export async function icone({ url }, go, may) {
  let u; try { u = new URL(url) } catch { throw new Error('Adresse du site non reconnue') }
  const bytes = async (r, cap) => { const l = []; let n = 0; for await (const b of r.body ?? []) { n += b.length; if (n > cap) break; l.push(b) } return Buffer.concat(l) }
  let base = u.href, icons = [], reached = false
  if (await may(u)) try {
    const { r, u: at } = await go(u); base = at.href; reached = true
    if (r.ok && /html/.test(r.headers.get('content-type') ?? '')) {
      const f = listed((await bytes(r, 1_500_000)).toString('utf8'), base); icons = f.icons
      if (f.manifest) try { const m = await go(new URL(f.manifest)), j = JSON.parse((await bytes(m.r, 300_000)).toString('utf8').replace(/^\uFEFF/, '')); icons = rank([...icons, ...(Array.isArray(j.icons) ? j.icons : []).filter(x => x?.src && !/^(maskable|monochrome)$/.test(String(x.purpose ?? '').trim())).map(x => ({ url: new URL(x.src, m.u).href, size: /svg/.test(x.type ?? '') ? 512 : side(x.sizes) || 64 }))]) } catch { /* manifeste absent ou abîmé */ }
    } else await r.body?.cancel()
  } catch (e) { if (/publiques|introuvable/.test(e.message)) throw e }
  const usual = ['/apple-touch-icon.png', '/favicon.svg', '/favicon.ico', '/favicon.png'].map(p => ({ url: new URL(p, base).href, size: 0 }))
  for (const x of rank([...icons.slice(0, 8), ...usual])) try {
    if (x.url.startsWith('data:')) { const m = x.url.match(/^data:([^,]*?)(;base64)?,([\s\S]*)$/i); if (!m) continue; const b = m[2] ? Buffer.from(m[3], 'base64') : Buffer.from(decodeURIComponent(m[3])), type = sniff(b); if (type && b.length < MAX) return { type, data: b.toString('base64'), from: 'page' }; continue }
    const { r } = await go(new URL(x.url)); reached = true; if (!r.ok) { await r.body?.cancel(); continue }
    const b = await bytes(r, MAX), type = sniff(b); if (type) return { type, data: b.toString('base64'), from: x.url }
  } catch { /* suivante */ }
  throw new Error(reached ? 'Ce site n’a pas d’icône' : 'Le site ne répond pas')
}
