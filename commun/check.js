import https from 'node:https'
import http from 'node:http'
import { lookup as lookup0 } from 'node:dns'
import tls from 'node:tls'
import { lookup } from 'node:dns/promises'

/** Adresse publique seulement : on ne teste ni ordinateur local ni réseau privé */
export function publicUrl(s) {
  try { const u = new URL(s), h = u.hostname.replace(/\.+$/, ''); if (!/^https?:$/.test(u.protocol) || u.port && !['80', '443'].includes(u.port) || !h.includes('.') || /(^|\.)(localhost|local|internal|lan|home|corp|intranet)$/.test(h) || /^[\d.]+$/.test(h) || h.includes(':')) return null; return u } catch { return null }
}
/** ::ffff:7f00:1 et 64:ff9b::7f00:1 cachent 127.0.0.1 : on lit l'adresse cachée */
const plain4 = ip => { const v = ip.toLowerCase().replace(/^(?:::ffff:|64:ff9b::)(?=[\d.]+$)/, ''), m = v.match(/^(?:::ffff:|64:ff9b::)([\da-f]{1,4}):([\da-f]{1,4})$/); if (!m) return v; const a = parseInt(m[1], 16), b = parseInt(m[2], 16); return [a >> 8, a & 255, b >> 8, b & 255].join('.') }
export const privateIp = ip0 => { const ip = plain4(ip0); return /^(0|10|127|169\.254|192\.168|192\.0\.0|198\.1[89]|2[2-5]\d|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])|172\.(1[6-9]|2\d|3[01]))\./.test(ip) || /^(::1?$|f[cd]|fe[89ab]|ff)/i.test(ip) }
/** Suit au plus 5 redirections, en vérifiant chaque adresse avant de l'ouvrir */
export async function visit(url, signal) {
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
export async function head(r, max = 3_000_000) {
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
    return { ok, status: r.status, ms: Date.now() - t, error: ok ? null : `Erreur ${r.status}`, final: r.url || url }
  } catch (e) {
    const code = e?.code && typeof e.code === 'string' ? e.code : e?.cause?.code ?? e?.name
    const txt = { ENOTFOUND: 'Domaine introuvable', ECONNREFUSED: 'Connexion refusée', TimeoutError: 'Pas de réponse à temps', CERT_HAS_EXPIRED: 'Certificat expiré' }[code]
    return { ok: false, status: null, ms: null, error: txt ?? `Injoignable (${code ?? 'inconnu'})` }
  }
}
/**
 * Temps d'un premier visiteur, sur une connexion neuve : annuaire, connexion, sécurité, puis attente du serveur.
 * Le test simple réutilise parfois une connexion ouverte : il donnait 25 ms un jour et 2 s le lendemain.
 */
export function timing(url, timeout = 12000) {
  const u = publicUrl(url); if (!u) return Promise.resolve(null); const t0 = performance.now(), at = {}, mark = k => { at[k] ??= performance.now() - t0 }
  const safe = (h, o, cb) => lookup0(h, o, (e, a, f) => { const l = Array.isArray(a) ? a : [{ address: a }]; if (!e && l.some(x => privateIp(x.address))) return cb(new Error('adresse')); cb(e, a, f) })
  return new Promise(done => {
    const end = v => { clearTimeout(stop); done(v); q.destroy() }, q = (u.protocol === 'https:' ? https : http).get(u, { agent: false, lookup: safe, headers: { 'user-agent': 'Mozilla/5.0 (compatible; YAK-surveillance)', accept: 'text/html', 'accept-encoding': 'gzip, br' } }, r => { mark('ttfb'); r.resume(); const n = x => Math.max(0, Math.round(x)), dns = at.dns ?? 0, tcp = at.tcp ?? dns, sec = at.tls ?? tcp; end({ total: n(at.ttfb), dns: n(dns), tcp: n(tcp - dns), tls: n(sec - tcp), wait: n(at.ttfb - sec) }) }), stop = setTimeout(() => end(null), timeout)
    q.on('socket', s => { s.on('lookup', () => mark('dns')); s.on('connect', () => mark('tcp')); s.on('secureConnect', () => mark('tls')) }); q.on('error', () => end(null))
  })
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
/** Vendeur du nom de domaine, tel que le registre le donne */
export const readRegistrar = j => { const e = j?.entities?.find(x => x.roles?.includes('registrar')), v = e?.vcardArray?.[1], n = v?.find(x => x[0] === 'org')?.[3] ?? v?.find(x => x[0] === 'fn')?.[3]; return typeof n === 'string' && n.trim() ? n.trim().slice(0, 80) : null }
export async function domainInfo(host) {
  const d = rootDomain(host), l = [REG[d.split('.').at(-1)], 'https://rdap.org/domain/'].filter(Boolean)
  for (const base of l) try {
    const r = await fetch(base + d, { signal: AbortSignal.timeout(12000), headers: { accept: 'application/rdap+json', 'user-agent': 'Mozilla/5.0 (compatible; YAK-surveillance)' } }), j = r.ok ? await r.json() : null, x = readRdap(j)
    if (x) return { expires: new Date(x).toISOString(), registrar: readRegistrar(j) }
  } catch { /* registre suivant */ }
  return { expires: null, registrar: null }
}
