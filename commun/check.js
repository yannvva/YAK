import tls from 'node:tls'
import { lookup } from 'node:dns/promises'

/** Adresse publique seulement : on ne teste ni ordinateur local ni réseau privé */
export function publicUrl(s) {
  try { const u = new URL(s), h = u.hostname.replace(/\.+$/, ''); if (!/^https?:$/.test(u.protocol) || u.port && !['80', '443'].includes(u.port) || !h.includes('.') || /(^|\.)(localhost|local|internal|lan|home|corp|intranet)$/.test(h) || /^[\d.]+$/.test(h) || h.includes(':')) return null; return u } catch { return null }
}
export const privateIp = ip => /^(0|10|127|169\.254|192\.168|192\.0\.0|198\.1[89]|2[2-5]\d|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|172\.(1[6-9]|2\d|3[01]))\./.test(ip.replace(/^::ffff:/i, '')) || /^(::1?$|f[cd]|fe[89ab]|ff)/i.test(ip)
/** Suit au plus 5 redirections, en vérifiant chaque adresse avant de l'ouvrir */
async function visit(url, signal) {
  for (let i = 0; i < 6; i++) {
    const u = publicUrl(url); if (!u) throw Object.assign(new Error('adresse'), { name: 'Adresse non publique' })
    let ips = []; try { ips = await lookup(u.hostname, { all: true }) } catch (e) { if (e?.code === 'ENOTFOUND') throw e }
    if (ips.some(x => privateIp(x.address))) throw Object.assign(new Error('adresse'), { name: 'Adresse non publique' })
    const r = await fetch(u, { redirect: 'manual', signal, headers: { 'user-agent': 'Mozilla/5.0 (compatible; YAK-surveillance)' } }), to = r.headers.get('location')
    if (r.status < 300 || r.status > 399 || !to) return r
    await r.body?.cancel(); url = new URL(to, u).href
  }
  throw Object.assign(new Error('boucle'), { name: 'Trop de redirections' })
}
/** Lit le texte d'une page et s'arrête à 3 Mo */
async function head(r, max = 3_000_000) {
  const rd = r.body?.getReader(), dec = new TextDecoder(); let out = '', n = 0; if (!rd) return ''
  for (;;) { const { done, value } = await rd.read(); if (done) return out + dec.decode(); n += value.length; out += dec.decode(value, { stream: true }); if (n >= max) { await rd.cancel(); return out } }
}

export async function ping(url, timeout = 15000) {
  const t = Date.now()
  try {
    const r = await visit(url, AbortSignal.timeout(timeout))
    await r.body?.cancel()
    // 401, 403 et 429 : le site répond mais refuse les robots, il n'est pas en panne
    const ok = r.status < 400 || [401, 403, 429].includes(r.status)
    return { ok, status: r.status, ms: Date.now() - t, error: ok ? null : `Erreur ${r.status}` }
  } catch (e) {
    const code = e?.code && typeof e.code === 'string' ? e.code : e?.cause?.code ?? e?.name
    const txt = { ENOTFOUND: 'Domaine introuvable', ECONNREFUSED: 'Connexion refusée', TimeoutError: 'Pas de réponse à temps', CERT_HAS_EXPIRED: 'Certificat expiré' }[code]
    return { ok: false, status: null, ms: null, error: txt ?? `Injoignable (${code ?? 'inconnu'})` }
  }
}
/** Ouvre une page et vérifie qu'un texte attendu y figure */
export async function checkPage({ url, text }, timeout = 15000) {
  try {
    const r = await visit(url, AbortSignal.timeout(timeout))
    if (r.status >= 400) { await r.body?.cancel(); return { url, ok: false, why: `erreur ${r.status}` } }
    if (!text) { await r.body?.cancel(); return { url, ok: true } }
    const flat = s => s.replace(/<[^>]+>/g, ' ').replace(/&#0?39;|&rsquo;|’/g, "'").replace(/\s+/g, ' ').toLowerCase(), ok = flat(await head(r)).includes(flat(text).trim())
    return { url, ok, ...(!ok && { why: 'texte attendu absent' }) }
  } catch { return { url, ok: false, why: 'pas de réponse' } }
}
export function sslExpiry(host) {
  return new Promise(done => {
    const s = tls.connect({ host, port: 443, servername: host, rejectUnauthorized: false, timeout: 10000 }, () => {
      const v = s.getPeerCertificate()?.valid_to; s.destroy(); done(v ? new Date(v).toISOString() : null)
    })
    s.on('error', () => done(null)); s.on('timeout', () => { s.destroy(); done(null) })
  })
}
const TWO = /\.(co|com|org|gov|ac|net)\.[a-z]{2}$/
export const rootDomain = host => host.split('.').slice(TWO.test(host) ? -3 : -2).join('.')
export const readRdap = j => j?.events?.find(e => e.eventAction === 'expiration')?.eventDate ?? null
/** Registre de chaque extension d'abord, puis l'annuaire général */
const REG = { fr: 'https://rdap.nic.fr/domain/', re: 'https://rdap.nic.fr/domain/', com: 'https://rdap.verisign.com/com/v1/domain/', net: 'https://rdap.verisign.com/net/v1/domain/' }
export async function domainExpiry(host) {
  const d = rootDomain(host), l = [REG[d.split('.').at(-1)], 'https://rdap.org/domain/'].filter(Boolean)
  for (const base of l) try {
    const r = await fetch(base + d, { signal: AbortSignal.timeout(12000), headers: { accept: 'application/rdap+json', 'user-agent': 'Mozilla/5.0 (compatible; YAK-surveillance)' } }), x = r.ok ? readRdap(await r.json()) : null
    if (x) return new Date(x).toISOString()
  } catch { /* registre suivant */ }
  return null
}
