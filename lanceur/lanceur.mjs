// Lanceur local de YAK. Il tourne sur ton ordinateur et n'écoute que lui (127.0.0.1).
// Il sert aussi de passerelle vers tes boîtes mail et ton serveur IA, sans rien enregistrer.
// Il démarre uniquement les scripts déjà écrits dans le package.json du dossier demandé, jamais une commande libre.
import { createServer, request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { execFile, spawn } from 'node:child_process'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { isIP } from 'node:net'
import { isAbsolute, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const WIN = process.platform === 'win32'
export function loadConfig(file) {
  let c = {}
  try { c = JSON.parse(readFileSync(file, 'utf8')) } catch {}
  if (typeof c.token !== 'string' || c.token.length < 32) { c = { ...c, token: randomBytes(24).toString('hex') }; writeFileSync(file, JSON.stringify(c, null, 2), { mode: 0o600 }) }
  return c
}
const same = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y) }
const git = (cwd, ...a) => new Promise(r => execFile('git', ['-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd, timeout: 8000, windowsHide: true, maxBuffer: 2e6 }, (e, o) => r(e ? null : o.trim())))

export function folder(p, win = WIN) {
  if (typeof p !== 'string' || !isAbsolute(p) || /[\0\r\n"]/.test(p) || (win ? !/^[A-Za-z]:[\\/](?![\\/])/.test(p) : p.startsWith('//'))) throw new Error('Donne le chemin complet du dossier, par exemple C:\\Sites\\monprojet')
  if (!existsSync(p)) throw new Error('Dossier introuvable sur cet ordinateur')
  const dir = realpathSync(p)
  if (win && !/^[A-Za-z]:[\\/]/.test(dir)) throw new Error('Les dossiers réseau ne sont pas acceptés')
  let pkg
  try { pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) } catch { throw new Error('Pas de package.json lisible dans ce dossier') }
  return { dir, pkg, scripts: Object.keys(pkg.scripts ?? {}).filter(s => /^[\w:.-]{1,60}$/.test(s) && !s.startsWith('-')) }
}
const manager = dir => existsSync(join(dir, 'pnpm-lock.yaml')) ? 'pnpm' : existsSync(join(dir, 'yarn.lock')) ? 'yarn' : 'npm'
const runs = new Map()
const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]/g
const view = r => r && { script: r.script, running: r.running, url: r.url, code: r.code, startedAt: r.startedAt, log: r.log.slice(-80) }

export function start(path, script) {
  const { dir, scripts } = folder(path), old = runs.get(dir)
  if (!scripts.includes(script)) throw new Error('Ce script n’existe pas dans package.json')
  if (old?.running) return view(old)
  if (!existsSync(join(dir, 'node_modules'))) throw new Error('Dépendances absentes. Lance « npm install » une première fois dans ce dossier.')
  const m = manager(dir), r = { script, running: true, url: null, code: null, startedAt: new Date().toISOString(), log: [] }
  const c = r.child = spawn(WIN ? `${m}.cmd` : m, ['run', script], { cwd: dir, env: { ...process.env, BROWSER: 'none', FORCE_COLOR: '0' }, windowsHide: true, detached: !WIN, shell: WIN, stdio: ['ignore', 'pipe', 'pipe'] })
  const eat = b => { for (const l of String(b).replace(ANSI, '').split(/\r?\n/)) { if (!l.trim()) continue; r.log.push(l.slice(0, 400)); if (r.log.length > 200) r.log.shift(); r.url ??= l.match(/https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?[^\s]*/)?.[0] ?? null } }
  c.stdout.on('data', eat); c.stderr.on('data', eat)
  c.on('error', e => { r.running = false; r.log.push(`Démarrage impossible : ${e.message}`) }); c.on('exit', code => { r.running = false; r.code = code })
  runs.set(dir, r)
  return view(r)
}
export function stop(path) {
  const r = runs.get(folder(path).dir)
  if (r?.running) { if (WIN) execFile('taskkill', ['/PID', String(r.child.pid), '/T', '/F'], { windowsHide: true }, () => {}); else try { process.kill(-r.child.pid, 'SIGTERM') } catch {} }
  return view(r) ?? null
}
export const stopAll = () => { for (const r of runs.values()) if (r.running) { if (WIN) execFile('taskkill', ['/PID', String(r.child.pid), '/T', '/F'], () => {}); else try { process.kill(-r.child.pid, 'SIGTERM') } catch {} } }
export async function info(path) {
  const { dir, pkg, scripts } = folder(path), top = await git(dir, 'rev-parse', '--is-inside-work-tree')
  let g = null
  if (top) {
    const [branch, log, dirty, ahead] = await Promise.all([git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'), git(dir, 'log', '-15', '--format=%h%x1f%s%x1f%an%x1f%cI'), git(dir, 'status', '--porcelain'), git(dir, 'rev-list', '--count', '@{u}..HEAD')])
    g = { branch, dirty: dirty ? dirty.split('\n').length : 0, ahead: ahead === null ? null : +ahead, commits: (log ?? '').split('\n').filter(Boolean).map(l => { const [sha, msg, by, at] = l.split('\x1f'); return { sha, msg: msg.slice(0, 140), by, at } }) }
  }
  return { name: String(pkg.name ?? ''), version: String(pkg.version ?? ''), scripts, installed: existsSync(join(dir, 'node_modules')), git: g, run: view(runs.get(dir)) ?? null }
}

/** Passerelle vers un serveur IA au format OpenAI : deux adresses seulement, sans redirection */
export function ia({ url, key, body }, onClose = () => {}) {
  return new Promise((ok, no) => {
    let u; try { u = new URL(url) } catch { return no(new Error('Adresse du serveur IA non reconnue')) }
    const get = u.pathname.endsWith('/models'), post = u.pathname.endsWith('/chat/completions')
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || !get && !post || get && body || post && !body) return no(new Error('Adresse du serveur IA non reconnue'))
    const data = body ? JSON.stringify(body) : undefined
    const q = (u.protocol === 'https:' ? httpsRequest : httpRequest)(u, { method: get ? 'GET' : 'POST', headers: { accept: 'application/json', ...(data && { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) }), ...(key && { authorization: 'Bearer ' + String(key).replace(/[\r\n]/g, '') }) } }, r => {
      let t = ''; r.setEncoding('utf8'); r.on('data', x => { t += x; if (t.length > 8_000_000) q.destroy(new Error('Réponse trop longue')) })
      r.on('end', () => { let json = {}; try { json = JSON.parse(t) } catch {} ok({ status: r.statusCode, json }) }); r.on('error', no)
    })
    q.setTimeout(600_000, () => q.destroy(new Error('Ton serveur IA met trop de temps à répondre'))); onClose(() => q.destroy())
    q.on('error', e => no(e.code ? new Error(`Ton serveur IA ne répond pas (${e.code})`) : e)); q.end(data)
  })
}
/** Lecture chez deux hébergeurs connus, quand le navigateur est bloqué */
export async function api({ url, token }, get = fetch) {
  let u; try { u = new URL(url) } catch {}
  if (!u || u.protocol !== 'https:' || !['api.netlify.com', 'api.vercel.com'].includes(u.host) || u.username) throw new Error('Service non reconnu')
  const r = await get(u, { redirect: 'error', headers: { authorization: 'Bearer ' + String(token).replace(/[\r\n]/g, '') }, signal: AbortSignal.timeout(20_000) })
  if (!r.ok) throw new Error(r.status === 401 ? 'expired' : `Le service a répondu ${r.status}`)
  return r.json()
}
/** Lit les informations publiques d'un site : accueil, mentions légales, contact */
export async function site({ url }, get = fetch) {
  let u; try { u = new URL(url) } catch { throw new Error('Adresse du site non reconnue') }
  if (!/^https?:$/.test(u.protocol) || u.username || !u.hostname.includes('.') || isIP(u.hostname)) throw new Error('Adresse du site non reconnue')
  const read = async p => { try { const r = await get(p, { signal: AbortSignal.timeout(12_000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; YAK)', accept: 'text/html' } }); if (!r.ok || !/html/.test(r.headers.get('content-type') ?? '')) { await r.body?.cancel(); return null } return (await r.text()).slice(0, 2_000_000) } catch { return null } }
  const home = await read(u.href); if (!home) throw new Error('Le site ne répond pas')
  const dec = s => s.replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/\s+/g, ' ').trim(), meta = (h, k) => { const t = h.match(new RegExp(`<meta[^>]+(?:name|property)=["']${k}["'][^>]*>`, 'i'))?.[0]; return t ? dec(t.match(/content=(?:"([^"]*)"|'([^']*)')/i)?.slice(1).find(Boolean) ?? '') : '' }
  const links = [...home.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)].flatMap(m => { try { return [{ href: new URL(dec(m[1]), u).href, text: dec(m[2].replace(/<[^>]+>/g, ' ')) }] } catch { return [] } }), same = links.filter(l => new URL(l.href).hostname === u.hostname), pick = re => same.find(l => re.test(l.href) || re.test(l.text))?.href
  const legal = pick(/mentions?-?_? ?l[ée]gales|legal-notice|\/legal/i), contact = pick(/contact/i), pages = [home, ...(await Promise.all([legal, contact].filter(Boolean).map(read))).filter(Boolean)], text = pages.map(p => dec(p.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '))).join(' ')
  const uniq = l => [...new Set(l)], emails = uniq([...text.matchAll(/[\w.+-]+@[\w-]+\.[a-z]{2,}(?:\.[a-z]{2,})?/gi), ...pages.join(' ').matchAll(/mailto:([\w.+-]+@[\w.-]+)/gi)].map(m => (m[1] ?? m[0]).toLowerCase())).filter(e => !/example|exemple|sentry|\.(png|jpg|webp)$/.test(e)).slice(0, 5), phones = uniq([...text.matchAll(/(?:\+33|\b0)\s?[1-9](?:[\s.-]?\d{2}){4}\b/g)].map(m => m[0].trim())).slice(0, 3), siret = text.match(/SIRET\s*(?:n°|:)?\s*((?:\d\s?){14})/i)?.[1].replace(/\s/g, ''), siren = siret?.slice(0, 9) ?? text.match(/SIREN\s*(?:n°|:)?\s*((?:\d\s?){9})/i)?.[1].replace(/\s/g, ''), tva = text.match(/\bFR\s?\d{2}\s?(?:\d{3}\s?){3}\b/)?.[0].replace(/\s/g, '')
  const social = uniq(links.filter(l => /(instagram|tiktok|facebook|linkedin|youtube|pinterest)\.com\/[^?]+/i.test(l.href) && !/share|intent/i.test(l.href)).map(l => l.href)).slice(0, 8), apps = uniq(links.filter(l => /apps\.apple\.com|play\.google\.com/i.test(l.href)).map(l => l.href)).slice(0, 2), has = async p => { try { const r = await get(new URL(p, u), { signal: AbortSignal.timeout(8000) }); await r.body?.cancel(); return r.ok } catch { return false } }, [sitemap, robots] = await Promise.all([has('/sitemap.xml'), has('/robots.txt')])
  return { url: u.href, title: dec(home.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').slice(0, 200), desc: (meta(home, 'description') || meta(home, 'og:description')).slice(0, 400), image: !!meta(home, 'og:image'), emails, phones, siren, siret, tva, social, apps, legal, contact, sitemap, robots, pages: uniq(same.map(l => l.href.split('?')[0])).length, thin: text.length < 400 }
}
let box
/** Lecture et envoi de mails : même code que la fonction Firebase, exécuté ici */
async function mail(d) {
  try { box ??= await import('../functions/mail.js') } catch { throw new Error('Il manque les modules mail. Lance « npm install » dans le dossier YAK, puis relance le lanceur.') }
  const wrong = box.checkCall(d); if (wrong) throw new Error(wrong)
  return box.mailbox(d)
}

export function server({ token, origins, port }) {
  return createServer(async (q, s) => {
    const o = q.headers.origin, okOrigin = o && (origins.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(o))
    const send = (c, b) => { s.writeHead(c, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(okOrigin && { 'access-control-allow-origin': o, vary: 'origin' }) }); s.end(JSON.stringify(b)) }
    // L'en-tête Host bloque les sites qui feraient pointer leur nom vers cet ordinateur
    if (![`127.0.0.1:${port()}`, `localhost:${port()}`].includes(q.headers.host) || !okOrigin) return send(403, { error: 'Origine refusée' })
    if (q.method === 'OPTIONS') { s.writeHead(204, { 'access-control-allow-origin': o, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'POST', 'access-control-allow-private-network': 'true', 'access-control-max-age': '600', vary: 'origin' }); return s.end() }
    if (q.method !== 'POST') return send(405, { error: 'Méthode refusée' })
    if (!same((q.headers.authorization ?? '').replace(/^Bearer /, ''), token)) return send(401, { error: 'Code du lanceur incorrect' })
    let body = ''; q.setEncoding('utf8') // sinon un accent coupé entre deux paquets est abîmé
    try { for await (const c of q) { body += c; if (body.length > (q.url === '/ia' ? 4_000_000 : q.url === '/mail' ? 300_000 : 10_000)) return send(413, { error: 'Demande trop longue' }) } const d = JSON.parse(body || '{}')
      if (q.url === '/ping') return send(200, { ok: true })
      if (q.url === '/info') return send(200, await info(d.path))
      if (q.url === '/start') return send(200, start(d.path, d.script))
      if (q.url === '/api') return send(200, await api(d))
      if (q.url === '/site') return send(200, await site(d))
      if (q.url === '/mail') return send(200, await mail(d))
      if (q.url === '/ia') return send(200, await ia(d, stop => s.on('close', () => { if (!s.writableEnded) stop() })))
      if (q.url === '/stop') return send(200, stop(d.path))
      send(404, { error: 'Inconnu' })
    } catch (e) { send(400, { error: e.message }) }
  })
}
if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  const cfg = loadConfig(join(homedir(), '.yvpro-lanceur.json')), here = join(fileURLToPath(import.meta.url), '..', '..')
  let id = ''
  try { id = JSON.parse(readFileSync(join(here, '.firebaserc'), 'utf8')).projects.default } catch {}
  const origins = [...(id ? [`https://${id}.web.app`, `https://${id}.firebaseapp.com`] : []), ...(cfg.origins ?? [])], srv = server({ token: cfg.token, origins, port: () => 4747 })
  srv.on('error', e => { console.error(e.code === 'EADDRINUSE' ? 'Le lanceur tourne déjà.' : e.message); process.exit(1) })
  srv.listen(4747, '127.0.0.1', () => console.log(`Lanceur YAK prêt.\n\nCode à coller dans YAK, Réglages, Lanceur local :\n${cfg.token}\n\nSites acceptés : ${origins.join(', ') || 'seulement localhost'}\nLaisse cette fenêtre ouverte.`))
  for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(s, () => { stopAll(); setTimeout(() => process.exit(0), 300) })
}
