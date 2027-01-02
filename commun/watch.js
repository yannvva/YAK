import { audit, evolve, suspects } from './audit.js'
import { checkPage, domainInfo, ping, publicUrl, sslExpiry } from './check.js'
export { publicUrl }
import { record } from './record.js'
const DAY = 864e5
/** Un passage complet sur un site : réponse, pages, certificat, domaine, puis mémoire des incidents. p = { url, watch, maint } */
export async function inspect(p, prev, now = new Date(), wait = 10000) {
  const u = publicUrl(p.url); if (!u) return null
  const old = prev ?? {}, same = old.url === p.url, bare = h => h.replace(/^www\./, '')
  let r = await ping(p.url)
  if (!r.ok) { await new Promise(x => setTimeout(x, wait)); r = await ping(p.url) } // évite les fausses alertes
  delete r.final; const out = { ...r, url: p.url, checkedAt: now.toISOString() }
  out.pages = r.ok ? await Promise.all((p.watch ?? []).slice(0, 10).filter(w => { const x = publicUrl(w.url); return x && bare(x.hostname) === bare(u.hostname) }).map(w => checkPage(w))) : []
  const { opened, closed, ...mem } = record(same ? old : null, { ...r, pages: r.ok ? out.pages : undefined }, out.checkedAt, { quiet: (p.maint ?? '') > out.checkedAt, day: now.toLocaleDateString('sv-SE', { timeZone: 'Europe/Paris' }), hour: +now.toLocaleTimeString('sv-SE', { timeZone: 'Europe/Paris' }).slice(0, 2) })
  Object.assign(out, mem)
  // Certificat et domaine changent peu : une fois par jour suffit
  const slow = !same || !old.slowAt || now - new Date(old.slowAt) > DAY, [ssl, dom, aud] = slow ? await Promise.all([u.protocol === 'https:' ? sslExpiry(u.hostname) : null, domainInfo(u.hostname), r.ok ? audit(p.url, { again: suspects(same ? old.audit : null) }).then(a => evolve(same ? old.audit : undefined, a)).catch(() => null) : null]) : []
  Object.assign(out, { sslExpires: ssl ?? (same ? old.sslExpires : null) ?? null, domainExpires: dom?.expires ?? (same ? old.domainExpires : null) ?? null, registrar: dom?.registrar ?? (same ? old.registrar : null) ?? null, ...(aud ?? (same && old.audit) ? { audit: aud ?? old.audit } : {}), slowAt: slow ? now.toISOString() : old.slowAt })
  return { out, opened, closed }
}
