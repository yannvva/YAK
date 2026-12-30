/* Connexion directe à un service (MCP) : la personne s'identifie sur le site du service, YAK reçoit un accès révocable.
   Le mot de passe n'arrive jamais ici. Rien n'est écrit sur le disque : la page range l'accès chiffré dans le coffre. */
import { createHash, randomBytes } from 'node:crypto'
import { lookup } from 'node:dns/promises'
import { privateIp, publicUrl } from '../commun/check.js'

const MS = 'https://login.microsoftonline.com/common/oauth2/v2.0/', MSCOPE = 'https://outlook.office.com/IMAP.AccessAsUser.All https://outlook.office.com/SMTP.Send offline_access', GTOKEN = 'https://oauth2.googleapis.com/token', PROTO = '2025-06-18', MIN = 60_000, b64 = b => Buffer.from(b).toString('base64url'), esc = s => String(s).replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`)
const wait = new Map() // demandes en cours, dix minutes au plus
const clean = () => { for (const [k, v] of wait) if (Date.now() - v.at > (v.dev ? 16 : 10) * MIN) wait.delete(k) }

export function mcp({ get = fetch, find = lookup } = {}) {
  /** Adresse https publique seulement, sans suivre de redirection : un serveur ne peut pas faire lire le réseau de la maison */
  async function ask(url, o = {}) {
    const u = publicUrl(url); if (!u || u.protocol !== 'https:' || u.username || u.password) throw new Error('Adresse de service refusée')
    const l = await find(u.hostname, { all: true }).catch(() => { throw new Error('Ce service est introuvable. Vérifie l’adresse et ta connexion.') }); if (!l.length || l.some(x => privateIp(x.address))) throw new Error('Adresse de service refusée')
    let r; try { r = await get(u.href, { redirect: 'manual', signal: AbortSignal.timeout(30_000), ...o }) } catch { throw new Error('Le service ne répond pas. Réessaie dans un instant.') }
    if (r.status > 299 && r.status < 400) throw new Error('Le service a changé d’adresse'); return r
  }
  const text = async r => { let n = 0, t = ''; const d = new TextDecoder(); if (!r.body) return ''; for await (const b of r.body) { n += b.length; if (n > 2_000_000) throw new Error('Réponse trop longue'); t += d.decode(b, { stream: true }) } return t + d.decode() }
  const json = async r => { try { return JSON.parse(await text(r)) } catch { return null } }, tryJson = async url => { try { const r = await ask(url, { headers: { accept: 'application/json' } }); if (!r.ok) { await r.body?.cancel(); return null } return await json(r) } catch { return null } }
  /** Une réponse arrive d'un bloc ou au fil de l'eau : on garde celle qui porte notre numéro */
  async function answer(r, id) {
    if (!/event-stream/.test(r.headers.get('content-type') ?? '')) return json(r)
    const d = new TextDecoder(); let t = '', n = 0; for await (const b of r.body) { n += b.length; if (n > 2_000_000) throw new Error('Réponse trop longue'); t += d.decode(b, { stream: true }).replace(/\r\n?/g, '\n'); let i; while ((i = t.indexOf('\n\n')) >= 0) { const ev = t.slice(0, i).split('\n').filter(l => l.startsWith('data:')).map(l => l.slice(5).trim()).join('\n'); t = t.slice(i + 2); try { const j = JSON.parse(ev); if (j.id === id) return j } catch { /* autre message */ } } } return null
  }
  async function rpc(c, ses, method, params, id) {
    const h = { 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...(c.access && { authorization: 'Bearer ' + c.access }), ...(ses.id && { 'mcp-session-id': ses.id }), ...(method !== 'initialize' && { 'mcp-protocol-version': ses.v ?? PROTO }) }
    const r = await ask(c.url, { method: 'POST', headers: h, body: JSON.stringify({ jsonrpc: '2.0', ...(id && { id }), method, ...(params && { params }) }) })
    if (r.status === 401) { const e = new Error('expire'); e.challenge = r.headers.get('www-authenticate') ?? ''; await r.body?.cancel(); throw e }
    if (!id) { await r.body?.cancel(); return null }
    if (!r.ok) { await r.body?.cancel(); throw new Error(r.status === 403 ? 'Ce service refuse cet accès. Relie-le de nouveau en acceptant la lecture.' : r.status === 429 ? 'Trop de demandes. Réessaie dans une minute.' : `Le service a répondu ${r.status}`) }
    const s = r.headers.get('mcp-session-id'); if (s) ses.id = s; const j = await answer(r, id); if (!j) throw new Error('Réponse illisible du service'); if (j.error) throw new Error(String(j.error.message ?? 'Le service a refusé').slice(0, 300)); return j.result
  }
  const hello = async (c, ses) => { const r = await rpc(c, ses, 'initialize', { protocolVersion: PROTO, capabilities: {}, clientInfo: { name: 'YAK', version: '1' } }, 1); ses.v = r?.protocolVersion; await rpc(c, ses, 'notifications/initialized'); return r }
  /** Où se connecter : le service l'annonce lui-même */
  async function door(url, challenge) {
    const u = new URL(url), path = u.pathname.replace(/\/$/, ''), told = challenge.match(/resource_metadata="([^"]+)"/)?.[1], prm = (told && await tryJson(told)) || (path && await tryJson(`${u.origin}/.well-known/oauth-protected-resource${path}`)) || await tryJson(`${u.origin}/.well-known/oauth-protected-resource`)
    const as = new URL(prm?.authorization_servers?.[0] ?? u.origin), p = as.pathname.replace(/\/$/, ''), l = [...(p ? [`${as.origin}/.well-known/oauth-authorization-server${p}`, `${as.origin}/.well-known/openid-configuration${p}`, `${as.origin}${p}/.well-known/openid-configuration`] : []), `${as.origin}/.well-known/oauth-authorization-server`, `${as.origin}/.well-known/openid-configuration`]
    for (const x of l) { const m = await tryJson(x); if (m?.authorization_endpoint && m.token_endpoint) return { m, resource: typeof prm?.resource === 'string' ? prm.resource : url, scope: challenge.match(/scope="([^"]+)"/)?.[1] ?? prm?.scopes_supported?.join(' ') } }
    throw new Error('Ce service ne propose pas la connexion directe. Utilise une clé.')
  }
  async function start({ url }, redirect) {
    clean(); const u = publicUrl(url); if (!u || u.protocol !== 'https:') throw new Error('L’adresse doit commencer par https://'); const c = { url: u.href }; let ch
    try { await hello(c, {}); return { open: true, conn: { url: c.url } } } catch (e) { if (e.message !== 'expire') throw e; ch = e.challenge }
    const { m, resource, scope } = await door(c.url, ch); if (m.code_challenge_methods_supported && !m.code_challenge_methods_supported.includes('S256')) throw new Error('Ce service utilise une connexion trop ancienne. Utilise une clé.')
    if (!m.registration_endpoint) throw new Error('Ce service n’accepte pas encore YAK en connexion directe. Utilise une clé.')
    const free = !m.token_endpoint_auth_methods_supported || m.token_endpoint_auth_methods_supported.includes('none'), rr = await ask(m.registration_endpoint, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json' }, body: JSON.stringify({ client_name: 'YAK', redirect_uris: [redirect], grant_types: ['authorization_code', 'refresh_token'], response_types: ['code'], token_endpoint_auth_method: free ? 'none' : 'client_secret_post' }) }), cl = await json(rr)
    if (!rr.ok || !cl?.client_id) throw new Error('Ce service n’accepte pas encore YAK en connexion directe. Utilise une clé.')
    const auth = publicUrl(m.authorization_endpoint); if (auth?.protocol !== 'https:') throw new Error('Page de connexion refusée')
    const state = b64(randomBytes(24)), verifier = b64(randomBytes(48)); for (const [k, v] of Object.entries({ response_type: 'code', client_id: cl.client_id, redirect_uri: redirect, state, code_challenge: b64(createHash('sha256').update(verifier).digest()), code_challenge_method: 'S256', resource, ...(scope && { scope }) })) auth.searchParams.set(k, v)
    wait.set(state, { at: Date.now(), verifier, redirect, issuer: m.issuer, conn: { url: c.url, token: m.token_endpoint, client: cl.client_id, secret: cl.client_secret, resource } }); return { state, auth: auth.href, host: auth.hostname }
  }
  async function token(c, body) {
    const r = await ask(c.token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded', accept: 'application/json' }, body: new URLSearchParams({ client_id: c.client, ...(c.secret && { client_secret: c.secret }), ...(c.resource && { resource: c.resource }), ...body }).toString() }), j = await json(r)
    if (!r.ok || !j?.access_token) throw new Error('Connexion expirée ou refusée. Relie ce service de nouveau.'); return { ...c, access: j.access_token, refresh: j.refresh_token ?? c.refresh, ...(c.url === 'google' && { scope: String(j.scope ?? c.scope ?? '') }), exp: j.expires_in ? Date.now() + j.expires_in * 1000 : undefined }
  }
  /** Google et OpenRouter : la même fenêtre de connexion, avec leur propre adresse */
  function account({ kind, id, secret, scopes, mail }, redirect) {
    clean(); const state = b64(randomBytes(24)), verifier = b64(randomBytes(48)), code_challenge = b64(createHash('sha256').update(verifier).digest()), go = (url, q) => { const u = new URL(url); for (const [k, v] of Object.entries(q)) u.searchParams.set(k, v); return u.href }
    if (kind === 'openrouter') { wait.set(state, { at: Date.now(), verifier, or: true }); return { state, auth: go('https://openrouter.ai/auth', { callback_url: redirect, code_challenge, code_challenge_method: 'S256', state }) } }
    if (kind === 'microsoft') return device(id)
    if (kind !== 'google') throw new Error('Service inconnu')
    if (!/^\d+-\w+\.apps\.googleusercontent\.com$/.test(id ?? '') || secret && !/^[\w-]{10,100}$/.test(secret)) throw new Error('Identifiant Google incorrect'); const l = (Array.isArray(scopes) ? scopes : []).filter(s => s === 'https://mail.google.com/' || /^https:\/\/www\.googleapis\.com\/auth\/[\w.]+$/.test(s)).slice(0, 12); if (!l.length) throw new Error('Aucun droit demandé')
    wait.set(state, { at: Date.now(), verifier, redirect, issuer: 'https://accounts.google.com', conn: { url: 'google', token: GTOKEN, client: id, ...(secret && { secret }) } })
    return { state, auth: go('https://accounts.google.com/o/oauth2/v2/auth', { client_id: id, redirect_uri: redirect, response_type: 'code', scope: l.join(' '), state, code_challenge, code_challenge_method: 'S256', access_type: 'offline', prompt: 'consent', ...(typeof mail === 'string' && /^[^\s@]+@[^\s@]+$/.test(mail) && { login_hint: mail }) }) }
  }
  /** Microsoft : un code court à taper sur leur page, sans clé secrète */
  async function device(id) {
    if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id ?? '')) throw new Error('Identifiant Microsoft incorrect')
    const j = await json(await ask(MS + 'devicecode', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ client_id: id, scope: MSCOPE }).toString() })); if (!j?.device_code || !/^https:\/\/(www\.)?microsoft\.com\/|^https:\/\/login\.microsoft(online)?\.com\//.test(j.verification_uri ?? '')) throw new Error(/AADSTS70002|7000218|AADSTS7000/.test(j?.error_description ?? '') ? 'Dans Microsoft Entra, autorise « Flux de clients publics » pour YAK.' : 'Microsoft refuse cet identifiant. Vérifie les réglages de l’application YAK.')
    const state = b64(randomBytes(24)); wait.set(state, { at: Date.now(), dev: j.device_code, gap: Math.max(3, +j.interval || 5) * 1000, last: Date.now(), conn: { url: 'microsoft', token: MS + 'token', client: id } }); return { state, code: String(j.user_code), auth: j.verification_uri }
  }
  async function poll(s) {
    if (s.busy || Date.now() - s.last < s.gap) return; s.busy = true; s.last = Date.now()
    try { const r = await ask(s.conn.token, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:device_code', client_id: s.conn.client, device_code: s.dev }).toString() }), j = await json(r); if (r.ok && j?.access_token) s.done = { ...s.conn, access: j.access_token, refresh: j.refresh_token, exp: Date.now() + (+j.expires_in || 3600) * 1000 }; else if (j?.error === 'slow_down') s.gap += 5000; else if (j?.error !== 'authorization_pending') s.error = /declined|denied/.test(j?.error ?? '') ? 'Tu as refusé l’accès.' : j?.error === 'expired_token' ? 'Le code a expiré. Recommence.' : 'Microsoft a refusé la connexion.' } catch { /* réseau coupé un instant : on réessaie */ } finally { s.busy = false }
  }
  /** Un accès Google ou Microsoft neuf, sans fenêtre */
  const renew = async ({ conn }) => { if (conn?.token === MS + 'token' && conn.refresh) return { conn: await token({ token: MS + 'token', url: 'microsoft', client: conn.client, refresh: conn.refresh }, { grant_type: 'refresh_token', refresh_token: conn.refresh, scope: MSCOPE }) }; if (conn?.token !== GTOKEN || !conn.refresh) throw new Error('Relie Google de nouveau'); return { conn: await token({ token: GTOKEN, url: 'google', client: conn.client, secret: conn.secret, refresh: conn.refresh }, { grant_type: 'refresh_token', refresh_token: conn.refresh }) } }
  async function orKey(s, code) { const r = await ask('https://openrouter.ai/api/v1/auth/keys', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code, code_verifier: s.verifier, code_challenge_method: 'S256' }) }), j = await json(r); if (!r.ok || !/^sk-or-[\w-]+$/.test(j?.key ?? '')) throw new Error('OpenRouter n’a pas donné d’accès. Recommence.'); return { url: 'openrouter', access: j.key } }
  /** Retour du service après la connexion ; seule une demande partie d'ici est acceptée */
  async function back(q) {
    clean(); const s = wait.get(q.get('state') ?? ''); if (!s || s.done || s.error) return [400, 'Cette connexion a expiré', 'Reviens dans YAK et recommence.']
    if (q.get('error')) { s.error = q.get('error') === 'access_denied' ? 'Tu as refusé l’accès.' : 'Le service a refusé la connexion.'; return [200, 'Connexion annulée', 'Tu peux fermer cette fenêtre.'] }
    if (q.get('iss') && s.issuer && q.get('iss') !== s.issuer || !q.get('code')) { s.error = 'Réponse inattendue du service.'; return [400, 'Connexion refusée', 'Reviens dans YAK et recommence.'] }
    s.busy = true; try { s.done = s.or ? await orKey(s, q.get('code')) : await token(s.conn, { grant_type: 'authorization_code', code: q.get('code'), redirect_uri: s.redirect, code_verifier: s.verifier }); return [200, 'C’est relié', 'Tu peux fermer cette fenêtre et revenir dans YAK.'] } catch (e) { s.error = e.message; return [200, 'La connexion n’a pas abouti', e.message] }
  }
  const result = ({ state }) => { const s = wait.get(state); if (!s) throw new Error('Cette connexion a expiré. Recommence.'); if (s.dev && !s.done && !s.error) return poll(s).then(() => s.done || s.error ? result({ state }) : { wait: true }); if (s.error) { wait.delete(state); throw new Error(s.error) } if (!s.done) return { wait: true }; wait.delete(state); return { conn: s.done } }
  /** Ouvre une séance, avec un accès neuf si l'ancien est fini */
  async function within(c0, f) {
    let c = { ...c0 }; if (c.refresh && c.exp && c.exp < Date.now() + MIN) c = await token(c, { grant_type: 'refresh_token', refresh_token: c.refresh })
    const go = async () => { const ses = {}; await hello(c, ses); return f((m, p, id) => rpc(c, ses, m, p, id)) }; let r
    try { r = await go() } catch (e) { if (e.message !== 'expire') throw e; if (!c.refresh) throw new Error('Connexion expirée. Relie ce service de nouveau.'); c = await token(c, { grant_type: 'refresh_token', refresh_token: c.refresh }); try { r = await go() } catch (x) { throw x.message === 'expire' ? new Error('Connexion expirée. Relie ce service de nouveau.') : x } }
    return { ...r, ...(c.access !== c0.access && { conn: c }) }
  }
  const all = async run => { const l = []; let cursor; for (let i = 0; i < 10; i++) { const r = await run('tools/list', cursor ? { cursor } : undefined, 10 + i); l.push(...r?.tools ?? []); cursor = r?.nextCursor; if (!cursor) break } return l.slice(0, 200) }
  const tools = ({ conn }) => within(conn, async run => ({ tools: (await all(run)).map(t => ({ name: String(t.name).slice(0, 100), title: String(t.title ?? t.annotations?.title ?? '').slice(0, 100), about: String(t.description ?? '').slice(0, 400), read: reads(t), args: Object.entries(t.inputSchema?.properties ?? {}).slice(0, 20).map(([k, v]) => ({ k, need: !!t.inputSchema.required?.includes(k), type: String(v?.type ?? ''), about: String(v?.description ?? '').slice(0, 120) })) })) }))
  /** Seuls les outils de lecture s'exécutent. La liste est relue à chaque fois : la page ne peut pas en décider autrement. */
  const call = ({ conn, name, args }) => within(conn, async run => {
    const t = (await all(run)).find(x => x.name === name); if (!t) throw new Error('Cet outil n’existe pas dans ce service'); if (!reads(t)) throw new Error('YAK ne fait que lire dans tes services reliés')
    const r = await run('tools/call', { name, arguments: args && typeof args === 'object' && !Array.isArray(args) ? args : {} }, 50), out = (r?.content ?? []).filter(x => x.type === 'text').map(x => x.text).join('\n') || (r?.structuredContent ? JSON.stringify(r.structuredContent) : ''); if (r?.isError) throw new Error(out.slice(0, 300) || 'Le service a refusé'); return { text: out.slice(0, 60_000) }
  })
  return { account, renew, start, back, result, tools, call }
}
/** Lecture seule : le service le dit, sinon le nom de l'outil doit être sans ambiguïté */
export const reads = t => { const a = t.annotations?.readOnlyHint, n = String(t.name).replace(/([a-z])([A-Z])/g, '$1_$2').toLowerCase(); if (a !== undefined) return a === true; return /(^|[-_ ])(get|list|search|read|reader|fetch|retrieve|find|lookup)([-_ ]|$)/.test(n) && !/(create|update|delete|remove|write|set|execute|run|deploy|send|transfer|pay|apply|merge|pause|restore|reset|manage)/.test(n) }
export const pageOf = ([code, title, sub]) => `<!doctype html><html lang="fr"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>YAK</title><style>body{font:16px/1.5 -apple-system,system-ui,sans-serif;display:grid;place-content:center;min-height:100vh;margin:0;text-align:center;background:#f5f5f7;color:#111}h1{font-size:24px;margin:0 0 6px}p{margin:0;color:#555}@media(prefers-color-scheme:dark){body{background:#000;color:#fff}p{color:#aaa}}</style><h1>${esc(title)}</h1><p>${esc(sub)}</p>`
