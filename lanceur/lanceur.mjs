// Lanceur local de YAK. Il tourne sur ton ordinateur et n'écoute que lui (127.0.0.1).
// Il sert aussi de passerelle vers tes boîtes mail et ton serveur IA, sans rien enregistrer. Seul le veilleur garde un fichier : les sites suivis et leurs tests.
// Il démarre uniquement les scripts du package.json du dossier demandé, ou son fichier start.sh, jamais une commande libre.
import { icone } from './icone.mjs'
import { createServer, request as httpRequest } from 'node:http'
import { request as httpsRequest } from 'node:https'
import { execFile, spawn } from 'node:child_process'
import { randomBytes, timingSafeEqual } from 'node:crypto'
import { existsSync, mkdtempSync, statSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { lookup, resolveMx, resolveSrv } from 'node:dns/promises'
import { isIP } from 'node:net'
import { pathToFileURL } from 'node:url'
import { isAbsolute, join, resolve, sep } from 'node:path'
import { mcp, pageOf } from './mcp.mjs'
import { write } from './scripts.mjs'
import { finder } from './trouver.mjs'
import { radar } from './radar.mjs'
import { accesses } from './acces.mjs'
import { links } from './liens.mjs'
import { autosOf } from './autos.mjs'
import { sheet } from './fiche.mjs'
import { mask, sudden } from './detail.mjs'
import { previews, target } from './apercu.mjs'
import { copies } from './copies.mjs'
import { startup, watcher } from './veille.mjs'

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
  if (typeof p !== 'string' || !isAbsolute(p) || /[\0\r\n"]/.test(p) || (win ? !/^[A-Za-z]:[\\/](?![\\/])/.test(p) : p.startsWith('//'))) throw new Error(`Donne le chemin complet du dossier, par exemple ${win ? 'C:\\Sites\\monprojet' : '/Users/moi/Sites/monprojet'}`)
  if (!existsSync(p)) throw new Error('Dossier introuvable sur cet ordinateur')
  const dir = realpathSync(p)
  if (win && !/^[A-Za-z]:[\\/]/.test(dir)) throw new Error('Les dossiers réseau ne sont pas acceptés')
  let pkg = {}, node = existsSync(join(dir, 'package.json')); if (!statSync(dir).isDirectory()) throw new Error('Ce chemin ne mène pas à un dossier')
  if (node) try { pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')) } catch { throw new Error('Le package.json de ce dossier est illisible') }
  // Projet sans package.json (Python, Go…) : son fichier start.sh sert de démarrage
  const sh = !win && existsSync(join(dir, 'start.sh')) ? ['start.sh'] : []
  return { dir, pkg, node, scripts: [...sh, ...Object.keys(pkg.scripts ?? {})].filter(s => /^[\w:.-]{1,60}$/.test(s) && !s.startsWith('-')) }
}
const manager = dir => existsSync(join(dir, 'pnpm-lock.yaml')) ? 'pnpm' : existsSync(join(dir, 'yarn.lock')) ? 'yarn' : 'npm'
const runs = new Map()
const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]/g
const eater = r => b => { for (const l of String(b).replace(ANSI, '').split(/\r?\n/)) { if (!l.trim()) continue; r.log.push(l.slice(0, 400)); if (r.log.length > 200) r.log.shift(); r.url ??= l.match(/https?:\/\/(?:localhost|127\.0\.0\.1)(?::\d+)?[^\s]*/)?.[0] ?? null } }
export const runOf = path => { try { const r = runs.get(keyOf(path)); return r ? { ...view(r), log: r.log.slice(-12), step: stepOf(r), file: r.file } : null } catch { return null } }
const view = r => r && { script: r.script, running: r.running, url: r.url, code: r.code, startedAt: r.startedAt, log: r.log.slice(-80) }

export function start(path, script) {
  const { dir, node, scripts } = folder(path), old = runs.get(dir), sh = script === 'start.sh'
  if (!scripts.includes(script)) throw new Error('Ce démarrage n’existe pas dans ce dossier')
  if (old?.running) return view(old)
  if (!sh && node && !existsSync(join(dir, 'node_modules'))) throw new Error('Dépendances absentes. Lance « npm install » une première fois dans ce dossier.')
  const m = manager(dir), r = { script, running: true, url: null, code: null, startedAt: new Date().toISOString(), log: [] }
  const c = r.child = spawn(sh ? '/bin/bash' : WIN ? `${m}.cmd` : m, sh ? ['start.sh'] : ['run', script], { cwd: dir, env: { ...process.env, BROWSER: 'none', FORCE_COLOR: '0' }, windowsHide: true, detached: !WIN, shell: WIN, stdio: ['ignore', 'pipe', 'pipe'] })
  const eat = eater(r)
  c.stdout.on('data', eat); c.stderr.on('data', eat)
  c.on('error', e => { r.running = false; r.log.push(`Démarrage impossible : ${e.message}`) }); c.on('exit', code => { r.running = false; r.code = code })
  runs.set(dir, r)
  return view(r)
}
const keyOf = path => { const p = resolve(path); return existsSync(p) ? realpathSync(p) : p }
/** Ce que le lancement est en train de faire, lu dans son journal */
const stepOf = r => r.log.filter(l => /^(» |ARRÊT : )/.test(l)).at(-1)?.replace(/^» /, '') ?? ''
/** Lance un projet avec le fichier que YAK crée pour lui : téléchargement si le dossier manque, dépendances, puis démarrage */
export function launch(p, where = HOME.scripts, home = homedir()) {
  if (WIN) return start(p.path, p.run || undefined); if (!where) throw new Error('Ouvre YAK avec son fichier de démarrage pour lancer un projet')
  const file = write(p, home, where), key = keyOf(p.path), old = runs.get(key); if (old?.running) return view(old)
  const r = { script: p.run || 'auto', file, running: true, url: null, code: null, startedAt: new Date().toISOString(), log: [] }
  const c = r.child = spawn('/bin/bash', [file], { cwd: home, env: { ...process.env, BROWSER: 'none', FORCE_COLOR: '0' }, detached: true, stdio: ['ignore', 'pipe', 'pipe'] }), eat = eater(r)
  c.stdout.on('data', eat); c.stderr.on('data', eat); c.on('error', e => { r.running = false; r.log.push(`Démarrage impossible : ${e.message}`) }); c.on('exit', code => { r.running = false; r.code = code }); runs.set(key, r); return view(r)
}
let doors; /** Connexions directes lues dans les fichiers des projets */
const access = () => doors ??= accesses()
let web, stash
const shelf = () => stash ??= copies()
/** Relit le code deux fois par jour : prévient si un projet se met à écrire dans une base */
export async function patrol(say) {
  const l = (await watchAll().scan([])).list, r = await webs().scan(l.map(x => ({ path: x.path, name: x.name })), { fresh: true }), by = new Map(); for (const x of r.news) if (x.w && x.at === r.at) { const k = x.path + x.base; by.set(k, { ...x, l: [...by.get(k)?.l ?? [], x.t] }) }
  for (const x of [...by.values()].slice(0, 3)) say(`${l.find(y => y.path === x.path)?.name ?? 'Un projet'} écrit maintenant dans ${x.l.slice(0, 3).map(t => t === '*' ? 'une table choisie à l’exécution' : t).join(', ')} (base ${x.base.split('|')[1]})`); return by.size
}
/** Ce que le code d'un dossier dit de lui, gardé dix minutes */
const READ = new Map(), once = async (k, fresh, f) => { const o = READ.get(k); if (!fresh && o && Date.now() - o.at < 6e5) return o.v; for (const [x, y] of READ) if (READ.size > 40 || Date.now() - y.at > 36e5) READ.delete(x); const v = f(); READ.set(k, { at: Date.now(), v }); try { return await v } catch (e) { READ.delete(k); throw e } }
const inHome = d => { if (typeof d !== 'string' || !isAbsolute(d) || !resolve(d).startsWith(homedir() + sep) || !existsSync(d)) throw new Error('Dossier introuvable sur cet ordinateur'); return resolve(d) }
const autos = async (dirs, fresh) => { const out = []; for (const d of [...new Set(dirs)].slice(0, 40)) { let p; try { p = inHome(d) } catch { continue } const fire = async () => { const w = await access().within(p).catch(() => null), e = w?.found.filter(x => x.kind === 'base').map(x => x.engine) ?? []; return { fire: !e.length || e.includes('firestore'), supa: e.includes('supabase'), sql: e.some(x => ['postgres', 'mysql', 'sqlite'].includes(x)) } }; out.push({ path: d, autos: await once('a:' + p, fresh, async () => autosOf(p, { opt: await fire() })).catch(() => []) }) } return out }
const webs = () => web ??= links({ within: d => access().within(d) })
/** Relit les bases déjà suivies : prévient d'une vague d'erreurs ou d'un arrêt net, une fois par jour et par sujet */
const TOLD = new Map()
export async function pulse(say) { let refs; try { refs = new Set(Object.keys(JSON.parse(readFileSync(join(homedir(), '.yak-suivi.json'), 'utf8')))) } catch { return 0 } let n = 0; for (const b of access().followed(refs).slice(0, 12)) try { const f = await once('f:' + b.id, false, () => access().flow({ id: b.id })); for (const t of sudden(f)) { const k = b.ref + t.replace(/\d+/g, ''), day = new Date().toDateString(); if (TOLD.get(k) === day) continue; TOLD.set(k, day); n++; say(`Base ${b.ref.split('/').pop()} : ${t}`) } } catch { /* base injoignable : la page le dira */ } return n }
let shots; const album = () => shots ??= previews({ exe: browserPath })
/** Visuel d'un projet : l'image gardée tout de suite, une neuve si elle a vieilli ou sur demande */
async function look({ id, path, url, fresh }) {
  const k = typeof path === 'string' && path ? path : String(id ?? url ?? ''); if (!k) return { none: true }; const old = album().kept(k); if (!fresh && old && Date.now() - Date.parse(old.at) < 12 * 36e5) return old
  let ports = []; if (path) { const root = inHome(path), l = (await watchAll().scan([root])).list.filter(x => x.path === root || x.path.startsWith(root + sep)); ports = l.flatMap(x => x.ports ?? []) } const t = target(ports, url); if (!t) return old ? { ...old, off: true } : { none: true, off: !!path }
  try { return await album().take(k, t) } catch (e) { if (old) return { ...old, err: e.message }; throw e }
}
let eye; /** Vue de tout ce qui tourne sur cet ordinateur */
const watchAll = () => eye ??= radar({ runs: () => [...runs].map(([path, r]) => ({ path, on: r.running, log: r.log })) })
/** Dossier des fichiers de lancement, donné par le service de YAK */
export const HOME = { scripts: '' }
export function stop(path) {
  const r = runs.get(keyOf(path))
  if (r?.running) { if (WIN) execFile('taskkill', ['/PID', String(r.child.pid), '/T', '/F'], { windowsHide: true }, () => {}); else try { process.kill(-r.child.pid, 'SIGTERM') } catch {} }
  return view(r) ?? null
}
export const stopAll = () => { for (const r of runs.values()) if (r.running) { if (WIN) execFile('taskkill', ['/PID', String(r.child.pid), '/T', '/F'], () => {}); else try { process.kill(-r.child.pid, 'SIGTERM') } catch {} } }
const STACK = { react: 'React', next: 'Next.js', vue: 'Vue', nuxt: 'Nuxt', svelte: 'Svelte', '@angular/core': 'Angular', astro: 'Astro', vite: 'Vite', typescript: 'TypeScript', tailwindcss: 'Tailwind', express: 'Express', '@nestjs/core': 'NestJS', firebase: 'Firebase', '@supabase/supabase-js': 'Supabase', stripe: 'Stripe', prisma: 'Prisma', three: 'Three.js', electron: 'Electron', 'react-native': 'React Native', expo: 'Expo' }
export async function info(path) {
  const { dir, pkg, node, scripts } = folder(path), top = await git(dir, 'rev-parse', '--is-inside-work-tree')
  let g = null
  if (top) {
    const [branch, log, dirty, ahead, origin] = await Promise.all([git(dir, 'rev-parse', '--abbrev-ref', 'HEAD'), git(dir, 'log', '-15', '--format=%h%x1f%s%x1f%an%x1f%cI'), git(dir, 'status', '--porcelain'), git(dir, 'rev-list', '--count', '@{u}..HEAD'), git(dir, 'remote', 'get-url', 'origin')])
    // Le nom du dépôt seulement : l'adresse complète peut contenir un jeton
    const repo = origin?.trim().match(/github\.com[/:]([\w-]+\/[\w.-]+?)(?:\.git)?$/i)?.[1] ?? null
    g = { repo, branch, dirty: dirty ? dirty.split('\n').length : 0, ahead: ahead === null ? null : +ahead, commits: (log ?? '').split('\n').filter(Boolean).map(l => { const [sha, msg, by, at] = l.split('\x1f'); return { sha, msg: msg.slice(0, 140), by, at } }) }
  }
  const deps = { ...pkg.dependencies, ...pkg.devDependencies }, stack = Object.keys(deps).filter(k => STACK[k]).map(k => `${STACK[k]} ${String(deps[k]).replace(/[^\d.]/g, '').split('.')[0]}`.trim()).slice(0, 8)
  return { stack, deps: Object.keys(deps).length, name: String(pkg.name ?? ''), version: String(pkg.version ?? ''), scripts, installed: !node || existsSync(join(dir, 'node_modules')), git: g, run: view(runs.get(dir)) ?? null }
}

/** Passerelle vers un serveur IA au format OpenAI : deux adresses seulement, sans redirection */
export function ia({ url, key, body }, onClose = () => {}, onFlow) {
  return new Promise((ok, no) => {
    let u; try { u = new URL(url) } catch { return no(new Error('Adresse du serveur IA non reconnue')) }
    const get = u.pathname.endsWith('/models'), post = u.pathname.endsWith('/chat/completions')
    if (!/^https?:$/.test(u.protocol) || u.username || u.password || !get && !post || get && body || post && !body) return no(new Error('Adresse du serveur IA non reconnue'))
    const data = body ? JSON.stringify(body) : undefined
    const q = (u.protocol === 'https:' ? httpsRequest : httpRequest)(u, { method: get ? 'GET' : 'POST', headers: { accept: 'application/json', ...(data && { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) }), ...(key && { authorization: 'Bearer ' + String(key).replace(/[\r\n]/g, '') }) } }, r => {
      // Réponse au fil de l'eau : chaque morceau repart tel quel vers la page
      if (onFlow && r.statusCode === 200 && /event-stream/.test(r.headers['content-type'] ?? '')) { r.on('error', no); return ok(onFlow(r)) }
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
  if (!u || u.protocol !== 'https:' || !['api.netlify.com', 'api.vercel.com', 'graph.instagram.com'].includes(u.host) || u.username) throw new Error('Service non reconnu')
  const r = await get(u, { redirect: 'error', headers: { authorization: 'Bearer ' + String(token).replace(/[\r\n]/g, '') }, signal: AbortSignal.timeout(20_000) })
  if (!r.ok) throw new Error(r.status === 401 ? 'expired' : `Le service a répondu ${r.status}`)
  return r.json()
}
/** Lit les informations publiques d'un site : accueil, mentions légales, contact */
export async function site({ url }, get = fetch, find = lookup) {
  let u; try { u = new URL(url) } catch { throw new Error('Adresse du site non reconnue') }
  if (!/^https?:$/.test(u.protocol) || u.username || !u.hostname.includes('.') || isIP(u.hostname)) throw new Error('Adresse du site non reconnue')
  // Chaque redirection est vérifiée : un site ne peut pas faire lire la box ou un service de cet ordinateur
  const go = async p => { let x = new URL(p); for (let i = 0; ; i++) { const r = await open(x, get, find), to = r.status > 299 && r.status < 400 && r.headers.get('location'); if (!to) return r; await r.body?.cancel(); if (i > 4) throw new Error('Trop de redirections'); x = new URL(to, x) } }
  const read = async p => { try { const r = await go(p); if (!r.ok || !/html/.test(r.headers.get('content-type') ?? '')) { await r.body?.cancel(); return null } return (await r.text()).slice(0, 2_000_000) } catch { return null } }
  const home = await read(u.href); if (!home) throw new Error('Le site ne répond pas')
  const dec = s => s.replace(/&amp;/g, '&').replace(/&#0?39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n)).replace(/\s+/g, ' ').trim(), meta = (h, k) => { const t = h.match(new RegExp(`<meta[^>]+(?:name|property)=["']${k}["'][^>]*>`, 'i'))?.[0]; return t ? dec(t.match(/content=(?:"([^"]*)"|'([^']*)')/i)?.slice(1).find(Boolean) ?? '') : '' }
  const links = [...home.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)].flatMap(m => { try { return [{ href: new URL(dec(m[1]), u).href, text: dec(m[2].replace(/<[^>]+>/g, ' ')) }] } catch { return [] } }), same = links.filter(l => new URL(l.href).hostname === u.hostname), pick = re => same.find(l => re.test(l.href) || re.test(l.text))?.href
  const legal = pick(/mentions?-?_? ?l[ée]gales|legal-notice|\/legal/i), contact = pick(/contact/i), pages = [home, ...(await Promise.all([legal, contact].filter(Boolean).map(read))).filter(Boolean)], text = pages.map(p => dec(p.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' '))).join(' ')
  const uniq = l => [...new Set(l)], emails = uniq([...text.matchAll(/[\w.+-]+@[\w-]+\.[a-z]{2,}(?:\.[a-z]{2,})?/gi), ...pages.join(' ').matchAll(/mailto:([\w.+-]+@[\w.-]+)/gi)].map(m => (m[1] ?? m[0]).toLowerCase())).filter(e => !/example|exemple|sentry|\.(png|jpg|webp)$/.test(e)).slice(0, 5), phones = uniq([...text.matchAll(/(?:\+33|\b0)\s?[1-9](?:[\s.-]?\d{2}){4}\b/g)].map(m => m[0].trim())).slice(0, 3), siret = text.match(/SIRET\s*(?:n°|:)?\s*((?:\d\s?){14})/i)?.[1].replace(/\s/g, ''), siren = siret?.slice(0, 9) ?? text.match(/SIREN\s*(?:n°|:)?\s*((?:\d\s?){9})/i)?.[1].replace(/\s/g, ''), tva = text.match(/\bFR\s?\d{2}\s?(?:\d{3}\s?){3}\b/)?.[0].replace(/\s/g, '')
  const social = uniq(links.filter(l => /(instagram|tiktok|facebook|linkedin|youtube|pinterest)\.com\/[^?]+/i.test(l.href) && !/share|intent/i.test(l.href)).map(l => l.href)).slice(0, 8), apps = uniq(links.filter(l => /apps\.apple\.com|play\.google\.com/i.test(l.href)).map(l => l.href)).slice(0, 2), has = async p => { try { const r = await go(new URL(p, u)); await r.body?.cancel(); return r.ok } catch { return false } }, [sitemap, robots] = await Promise.all([has('/sitemap.xml'), has('/robots.txt')])
  return { url: u.href, title: dec(home.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').slice(0, 200), desc: (meta(home, 'description') || meta(home, 'og:description')).slice(0, 400), image: !!meta(home, 'og:image'), emails, phones, siren, siret, tva, social, apps, legal, contact, sitemap, robots, pages: uniq(same.map(l => l.href.split('?')[0])).length, thin: text.length < 400 }
}
const secret = ip => { const v = ip.toLowerCase().replace(/^::ffff:/, ''); return isIP(v) === 4 ? /^(0|10|127)\.|^169\.254\.|^192\.168\.|^192\.0\.0\.|^172\.(1[6-9]|2\d|3[01])\.|^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.|^198\.1[89]\.|^(22[4-9]|2[3-5]\d)\./.test(v) : /^(::1?|f[cd]|fe[89ab]|ff|64:ff9b|2001:db8)/.test(v) }
/** Refuse les adresses de cet ordinateur et du réseau : seules les pages publiques se lisent */
async function open(u, get, find) { if (!/^https?:$/.test(u.protocol) || u.username || u.password || u.port && !['80', '443'].includes(u.port) || !u.hostname.includes('.') || isIP(u.hostname.replace(/^\[|\]$/g, ''))) throw new Error('Seules les pages publiques se lisent'); const l = await find(u.hostname, { all: true }).catch(() => { throw new Error('Ce site est introuvable') }); if (!l.length || l.some(x => secret(x.address))) throw new Error('Seules les pages publiques se lisent'); return get(u.href, { redirect: 'manual', signal: AbortSignal.timeout(15_000), headers: { 'user-agent': 'Mozilla/5.0 (compatible; YAK/1.0)', accept: 'text/html,application/json,text/plain;q=.8', 'accept-language': 'fr' } }) }
const dec1 = s => s.replace(/&nbsp;/g, ' ').replace(/&#x([0-9a-f]{1,6});/gi, (_, h) => cp(parseInt(h, 16))).replace(/&#(\d{1,7});/g, (_, n) => cp(+n)).replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&euro;/g, '€').replace(/&eacute;/g, 'é').replace(/&egrave;/g, 'è').replace(/&agrave;/g, 'à').replace(/&ccedil;/g, 'ç').replace(/&laquo;/g, '«').replace(/&raquo;/g, '»').replace(/&(r|l)squo;/g, '’').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'), cp = n => { try { return String.fromCodePoint(n) } catch { return '' } }, bare = h => dec1(h.replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ')).replace(/[ \t\u00a0]+/g, ' ').replace(/ ?\n ?/g, '\n').trim()
/** Un site peut interdire la lecture automatique : on respecte son robots.txt */
export function allowed(txt, path) { let on = false, last = '', best = ['', true]; for (const raw of txt.split(/\r?\n/)) { const m = raw.replace(/#.*/, '').match(/^\s*(user-agent|allow|disallow)\s*:\s*(.*?)\s*$/i); if (!m) continue; const k = m[1].toLowerCase(); if (k === 'user-agent') { on = (last === 'user-agent' && on) || /^(\*|yak)$/i.test(m[2]) } else if (on && m[2]) { const re = new RegExp('^' + m[2].replace(/[.+?^{}()|[\]\\]/g, '\\$&').replace(/\*+/g, '.*').replace(/\$(?!$)/g, '\\$')); if (m[2].length >= best[0].length && re.test(path)) best = [m[2], k === 'allow'] } last = k } return best[1] }
export async function page({ url, js, now = new Date().toISOString().slice(0, 10) }, get = fetch, find = lookup, draw = render) {
  let u; try { u = new URL(/^https?:/i.test(url) ? url : 'https://' + String(url).replace(/^webcal:\/\//i, '')) } catch { throw new Error('Adresse non reconnue') }
  const rob = await open(new URL('/robots.txt', u), get, find).then(async r => r.ok && /text/.test(r.headers.get('content-type') ?? 'text') ? (await r.text()).slice(0, 200_000) : (await r.body?.cancel(), ''), e => { if (/publiques|introuvable/.test(e.message)) throw e; return '' }); if (!allowed(rob, u.pathname + u.search)) throw new Error('Ce site demande de ne pas lire cette page automatiquement.')
  let r; const host0 = u.host; for (let i = 0; ; i++) { r = await open(u, get, find); const to = r.status > 299 && r.status < 400 && r.headers.get('location'); if (!to) break; await r.body?.cancel(); if (i > 4) throw new Error('Trop de redirections'); u = new URL(to, u) }
  if (!r.ok) { await r.body?.cancel(); throw new Error(r.status === 403 || r.status === 429 ? 'Ce site refuse la lecture automatique.' : r.status === 404 ? 'Cette page n’existe pas.' : `Le site a répondu ${r.status}`) }
  const type = r.headers.get('content-type') ?? ''; if (!/html|json|text|xml|calendar/.test(type)) { await r.body?.cancel(); throw new Error('Ce lien n’est pas une page de texte.') }
  let raw = ''; const td = new TextDecoder(/charset=["']?([\w-]+)/i.exec(type)?.[1] ?? 'utf-8'); let n = 0; for await (const b of r.body) { n += b.length; raw += td.decode(b, { stream: true }); if (n > 3_000_000) break }
  const L = await import('./lire.mjs')
  if (/BEGIN:VCALENDAR/.test(raw.slice(0, 2000))) { const events = L.ics(raw); return { ...blank(u), title: raw.match(/^X-WR-CALNAME:(.*)$/m)?.[1]?.trim() || u.hostname, text: events.map(e => `- ${e.title}, ${e.d}`).join('\n').slice(0, 40_000), events } }
  if (!/html/.test(type) && /<(rss|feed|rdf:RDF)\b/i.test(raw.slice(0, 3000))) { const l = L.feed(raw, u.href); return { ...blank(u), title: L.bareText(raw.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1]).slice(0, 200) || u.hostname, text: l.map(x => `- ${x.text}`).join('\n').slice(0, 40_000), links: l, events: l.filter(x => x.start).map(x => ({ title: x.text, d: x.start.d, t: x.start.t, url: x.url, how: 'flux' })), more: l.filter(x => !x.start).slice(0, 60) } }
  if (!/html/.test(type) && !/^\s*<(!doctype|html)/i.test(raw)) { let events = []; if (/json/.test(type)) try { events = L.events(`<script type="application/json">${raw.replace(/<\/script/gi, '')}</script>`, u.href, now) } catch { /* autre format */ } return { ...blank(u), title: u.pathname.split('/').pop() || u.hostname, text: raw.slice(0, 40_000), events } }
  let out = await read(raw, u, now, L)
  // Page construite par du JavaScript : on l'ouvre dans le navigateur de l'ordinateur, sans compte ni cookies
  if (js || js !== false && out.text.length < 220 && !out.products.length && !out.events.length && /<script\b/i.test(raw)) try { const full = await draw(u.href); if (full.length > 400) { const o = await read(full, u, now, L); if (o.text.length > out.text.length || o.events.length || o.products.length) out = { ...o, js: true } } } catch (e) { out.thin = e.message }
  return host0 === u.host ? out : { ...out, moved: true }
}
const blank = u => ({ url: u.href, title: '', desc: '', text: '', tables: [], products: [], links: [], events: [], more: [], feeds: [], at: new Date().toISOString() })
const EDGE = ['Microsoft\\Edge\\Application\\msedge.exe', 'Google\\Chrome\\Application\\chrome.exe', 'BraveSoftware\\Brave-Browser\\Application\\brave.exe']
export const browserPath = () => [process.env.YAK_NAVIGATEUR, ...(process.platform === 'win32' ? [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, process.env.LOCALAPPDATA].filter(Boolean).flatMap(d => EDGE.map(e => join(d, e))) : process.platform === 'darwin' ? ['/Applications', join(homedir(), 'Applications')].flatMap(d => ['Google Chrome', 'Microsoft Edge', 'Brave Browser', 'Chromium'].map(n => join(d, `${n}.app`, 'Contents', 'MacOS', n))) : ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser', '/usr/bin/microsoft-edge'])].find(p => p && existsSync(p))
let drawing = Promise.resolve()
/** Une feuille écrite par YAK, rendue en PDF par le navigateur de l'ordinateur. Ni script, ni réseau : seulement du texte et du style. */
export function pdf({ title, html, css }) {
  if (typeof html !== 'string' || !html || html.length > 1_500_000 || typeof css !== 'string' || css.length > 200_000) throw new Error('Document vide ou trop long'); if (/<\s*(script|iframe|object|embed|link|meta|base|form)\b|\son\w+\s*=|javascript:/i.test(html) || /<\/style|@import|url\(/i.test(css)) throw new Error('Document refusé')
  const run = async () => {
    const exe = browserPath(); if (!exe) throw new Error('Le PDF a besoin d’Edge ou de Chrome, introuvable sur cet ordinateur.'); const dir = mkdtempSync(join(tmpdir(), 'yak-pdf-')), src = join(dir, 'page.html'), out = join(dir, 'page.pdf')
    try {
      writeFileSync(src, `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:"><title>${String(title ?? 'Document').replace(/[<>&]/g, ' ').slice(0, 200)}</title><style>${css}</style></head><body>${html}</body></html>`)
      await new Promise((ok, ko) => { const c = spawn(exe, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', `--user-data-dir=${join(dir, 'profil')}`, '--host-resolver-rules=MAP * ~NOTFOUND', ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), '--no-pdf-header-footer', `--print-to-pdf=${out}`, pathToFileURL(src).href], { windowsHide: true, stdio: 'ignore' }), t = setTimeout(() => { c.kill('SIGKILL'); ko(new Error('Le PDF met trop de temps à se fabriquer.')) }, 40_000); c.on('error', () => { clearTimeout(t); ko(new Error('Le navigateur n’a pas pu s’ouvrir.')) }); c.on('close', () => { clearTimeout(t); ok() }) })
      // Edge rend parfois la main avant d'avoir fini d'écrire
      for (let i = 0; i < 40; i++) { try { const b = readFileSync(out); if (b.length > 500 && b.subarray(-1024).includes('%%EOF')) return { data: b.toString('base64') } } catch { /* pas encore là */ } await new Promise(x => setTimeout(x, 200)) } throw new Error('Le PDF n’a pas pu être fabriqué.')
    } finally { setTimeout(() => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }) } catch { /* encore ouvert : Windows le videra */ } }, 1500) }
  }
  const p = drawing.then(run, run); drawing = p.catch(() => {}); return p
}
/** Une page à la fois, dans un profil vide effacé ensuite. Le réseau privé reste hors d'atteinte. */
export function render(url) {
  const run = async () => {
    const exe = browserPath(); if (!exe) throw new Error('Cette page a besoin d’un navigateur (Edge ou Chrome), introuvable sur cet ordinateur.')
    const dir = mkdtempSync(join(tmpdir(), 'yak-page-')), no = ['localhost', '*.localhost', '*.local', '*.lan', '*.internal', '0.*', '10.*', '127.*', '169.254.*', '192.168.*', ...Array.from({ length: 16 }, (_, i) => `172.${16 + i}.*`), '[*]'].map(h => `MAP ${h} ~NOTFOUND`).join(' , ')
    try {
      return await new Promise((ok, ko) => {
        const c = spawn(exe, ['--headless=new', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--mute-audio', '--deny-permission-prompts', '--window-size=1280,2400', '--lang=fr-FR', `--user-data-dir=${dir}`, `--host-resolver-rules=${no}`, ...(process.getuid?.() === 0 ? ['--no-sandbox'] : []), '--virtual-time-budget=9000', '--timeout=20000', '--dump-dom', url], { windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] })
        let t = ''; const stop = setTimeout(() => { c.kill('SIGKILL'); t.length > 400 ? ok(t) : ko(new Error('La page met trop de temps à s’afficher.')) }, 35_000); c.stdout.setEncoding('utf8'); c.stdout.on('data', x => { t += x; if (t.length > 6_000_000) c.kill('SIGKILL') })
        c.on('error', () => { clearTimeout(stop); ko(new Error('Le navigateur n’a pas pu s’ouvrir.')) }); c.on('close', () => { clearTimeout(stop); ok(t) })
      })
    } finally { setTimeout(() => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }) } catch { /* encore ouvert : Windows le videra */ } }, 1500) }
  }
  const p = drawing.then(run, run); drawing = p.catch(() => {}); return p
}
async function read(raw, u, now, L) {
  const h = raw.replace(/<!--[\s\S]*?-->/g, ''), products = [], num = v => { const x = Number(String(v ?? '').replace(/[^\d.,]/g, '').replace(/,(?=\d{1,2}$)/, '.').replace(/,/g, '')); return x > 0 ? x : undefined }
  const walk = (x, d = 0) => { if (!x || typeof x !== 'object' || d > 8 || products.length > 199) return; if (Array.isArray(x)) return x.forEach(y => walk(y, d + 1)); if ([x['@type']].flat().some(t => /^(Product|Service|Offer)$/.test(t)) && x.name) { const o = [x.offers].flat()[0] ?? x; products.push({ name: bare(String(x.name)).slice(0, 200), price: num(o?.price ?? o?.lowPrice), currency: o?.priceCurrency, stock: /InStock/.test(o?.availability ?? '') ? 'En stock' : /OutOfStock|SoldOut/.test(o?.availability ?? '') ? 'Épuisé' : undefined, brand: typeof x.brand === 'string' ? x.brand : x.brand?.name, url: typeof x.url === 'string' ? x.url : undefined, note: num(x.aggregateRating?.ratingValue), date: x.startDate }) } Object.values(x).forEach(y => walk(y, d + 1)) }
  for (const m of h.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) try { walk(JSON.parse(m[1].trim())) } catch { /* bloc illisible */ }
  const meta = k => dec1(h.match(new RegExp(`<meta\\b[^>]*(?:name|property)=["']${k}["'][^>]*>`, 'i'))?.[0].match(/content=["']([^"']*)/i)?.[1] ?? ''), clean = h.replace(/<(script|style|noscript|svg|template|iframe)\b[\s\S]*?<\/\1>/gi, ' ')
  const tables = [...clean.matchAll(/<table\b[\s\S]*?<\/table>/gi)].slice(0, 12).map(t => [...t[0].matchAll(/<tr\b[\s\S]*?<\/tr>/gi)].slice(0, 500).map(x => [...x[0].matchAll(/<t[hd]\b[^>]*>([\s\S]*?)<\/t[hd]>/gi)].slice(0, 20).map(c => bare(c[1]).replace(/\n/g, ' ').slice(0, 300)))).filter(t => t.length > 1 && t[0].length > 1)
  const main = clean.match(/<main\b[\s\S]*<\/main>/i)?.[0] ?? clean.match(/<article\b[\s\S]*<\/article>/i)?.[0] ?? clean.match(/<body\b[\s\S]*/i)?.[0] ?? clean, text = bare(main.replace(/<(nav|footer|header|form)\b[\s\S]*?<\/\1>/gi, ' ').replace(/<h([1-3])\b[^>]*>([\s\S]*?)<\/h\1>/gi, (_, l, t) => `\n\n${'#'.repeat(+l)} ${bare(t).replace(/\n/g, ' ')}\n`).replace(/<li\b[^>]*>/gi, '\n- ').replace(/<\/(p|div|section|tr|ul|ol|table|dt|dd)>/gi, '\n')).replace(/\n{3,}/g, '\n\n')
  const seen = new Set(), links = [...clean.matchAll(/<a\b[^>]*href=["']([^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi)].flatMap(m => { try { const x = new URL(dec1(m[1]), u), t = bare(m[2]).replace(/\n/g, ' ').slice(0, 100); if (!/^https?:$/.test(x.protocol) || !t || seen.has(x.href)) return []; seen.add(x.href); return [{ url: x.href, text: t }] } catch { return [] } }), legal = links.slice(120).filter(l => /mention|l[ée]gal|cgv|cgu|conditions|confidential|privacy/i.test(l.url + l.text)).slice(0, 12), foot = [...clean.matchAll(/<footer\b[^>]*>([\s\S]*?)<\/footer>/gi)].map(m => bare(m[1])).join('\n').slice(0, 4000)
  const t = L.trails(raw, u.href)
  return { ...blank(u), events: L.events(raw, u.href, now), more: t.more, next: t.next, feeds: t.feeds, title: bare(h.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? '').slice(0, 200), desc: (meta('description') || meta('og:description')).slice(0, 400), text: text.slice(0, 40_000), foot, tables, products, links: [...links.slice(0, 120), ...legal], yak: h.match(/data-projet=["']([\w-]+)["']/)?.[1], at: new Date().toISOString() }
}
/** Abonnés affichés sur une page de profil publique, si le réseau permet la lecture automatique */
export async function fansOf({ url }, get = fetch, find = lookup) {
  let u; try { u = new URL(url) } catch { throw new Error('Adresse non reconnue') }
  const rob = await open(new URL('/robots.txt', u), get, find).then(async r => r.ok ? (await r.text()).slice(0, 200_000) : (await r.body?.cancel(), ''), e => { if (/publiques|introuvable/.test(e.message)) throw e; return '' }); if (!allowed(rob, u.pathname + u.search)) return { no: true }
  let r; for (let i = 0; ; i++) { r = await open(u, get, find); const to = r.status > 299 && r.status < 400 && r.headers.get('location'); if (!to) break; await r.body?.cancel(); if (i > 4) return { no: true }; u = new URL(to, u) } if (!r.ok) { await r.body?.cancel(); return { no: true } }
  let raw = '', n = 0; const td = new TextDecoder(); for await (const b of r.body) { n += b.length; raw += td.decode(b, { stream: true }); if (n > 4_000_000) break }
  const exact = raw.match(/"(?:followerCount|follower_count|followersCount)"\s*:\s*"?(\d+)/)?.[1]; if (exact) return { text: `${exact} followers` }
  const yt = raw.match(/"([\d.,\s\u00a0\u202f]+(?:k|M|Md)?(?:\s|\u00a0)*(?:d.)?(?:\s|\u00a0)*(?:abonnés|subscribers))"/i)?.[1]; if (yt) return { text: yt }
  const meta = raw.match(/<meta\b[^>]*(?:name|property)=["'](?:og:)?description["'][^>]*>/i)?.[0].match(/content=["']([^"']*)/i)?.[1]; return meta && /follower|abonn|subscriber/i.test(meta) ? { text: meta.slice(0, 400) } : { no: true }
}
/** Une image publique, pour l'incruster dans une vidéo : 8 Mo au plus, jamais un autre type de fichier */
export async function image({ url }, get = fetch, find = lookup) {
  let u; try { u = new URL(url) } catch { throw new Error('Adresse d’image non reconnue') } let r
  for (let i = 0; ; i++) { r = await open(u, get, find); const to = r.status > 299 && r.status < 400 && r.headers.get('location'); if (!to) break; await r.body?.cancel(); if (i > 4) throw new Error('Trop de redirections'); u = new URL(to, u) }
  const type = (r.headers.get('content-type') ?? '').split(';')[0]; if (!r.ok || !/^image\/(jpeg|png|webp|avif|gif)$/.test(type)) { await r.body?.cancel(); throw new Error('Image illisible') }
  const l = []; let n = 0; for await (const b of r.body) { n += b.length; if (n > 8_000_000) throw new Error('Image trop lourde'); l.push(b) } return { type, data: Buffer.concat(l).toString('base64') }
}
/** L'icône d'un site, lue comme le fait un navigateur, sans jamais toucher au réseau local */
export function icon(d, get = fetch, find = lookup) {
  const go = async u => { for (let i = 0; ; i++) { const r = await open(u, get, find), to = r.status > 299 && r.status < 400 && r.headers.get('location'); if (!to) return { r, u }; await r.body?.cancel(); if (i > 4) throw new Error('Trop de redirections'); u = new URL(to, u) } }
  const may = async u => { try { const { r } = await go(new URL('/robots.txt', u)); if (r.ok && /text/.test(r.headers.get('content-type') ?? 'text')) return allowed((await r.text()).slice(0, 200_000), u.pathname + u.search); await r.body?.cancel() } catch (e) { if (/publiques|introuvable/.test(e.message)) throw e } return true }
  return icone(d, go, may)
}
/** Un vrai test de site : code de réponse, pages suivies, et une fois par jour le certificat et le domaine */
export async function check({ url, watch = [], slow }) {
  const C = await import('../commun/check.js'), u = C.publicUrl(url); if (!u) throw new Error('Adresse de site non reconnue'); let r = await C.ping(u.href, 12_000); if (!r.ok) { await new Promise(x => setTimeout(x, 3000)); r = await C.ping(u.href, 12_000) }
  const bare = h => h.replace(/^www\./, ''), l = (Array.isArray(watch) ? watch : []).slice(0, 10).filter(w => { const x = C.publicUrl(w?.url); return x && bare(x.hostname) === bare(u.hostname) }), [pages, ssl, dom, time] = await Promise.all([r.ok ? Promise.all(l.map(w => C.checkPage({ url: w.url, text: w.text }, 12_000))) : [], slow && u.protocol === 'https:' ? C.sslExpiry(u.hostname) : null, slow ? C.domainInfo(u.hostname) : null, r.ok ? C.timing(r.final ?? u.href) : null])
  return { ...r, ...(time && { ms: time.total, time }), pages, ssl, dom: dom?.expires ?? null, registrar: dom?.registrar ?? null }
}
let box
/** Lecture et envoi de mails : le mot de passe vient du coffre à chaque appel, rien n'est gardé */
/** Serveurs de la boîte, trouvés par son domaine : ce qu'il annonce, sinon l'hébergeur qui reçoit ses mails */
const MX = [[/google(mail)?\.com$/, 'Google Workspace', 'imap.gmail.com', 'smtp.gmail.com', 465], [/ovh\.(net|com|ca)$/, 'OVH', 'ssl0.ovh.net', 'ssl0.ovh.net', 465], [/hostinger\.com$/, 'Hostinger', 'imap.hostinger.com', 'smtp.hostinger.com', 465], [/(ionos|kundenserver|1and1)\.\w+$/, 'IONOS', 'imap.ionos.fr', 'smtp.ionos.fr', 465], [/gandi\.net$/, 'Gandi', 'mail.gandi.net', 'mail.gandi.net', 465], [/infomaniak\.\w+$/, 'Infomaniak', 'mail.infomaniak.com', 'mail.infomaniak.com', 465], [/zoho\.(eu|com)$/, 'Zoho', 'imappro.zoho.eu', 'smtppro.zoho.eu', 465], [/o2switch\.net$/, 'o2switch', '', '', 465], [/(outlook|office365)\.com$|\.mx\.microsoft$/, 'Microsoft 365', '', '', 587]]
export async function guessMail({ domain }, dns = { resolveMx, resolveSrv }) {
  if (!/^([a-z0-9-]+\.)+[a-z]{2,}$/i.test(domain ?? '')) throw new Error('Adresse incomplète'); const srv = async n => (await dns.resolveSrv(n + '.' + domain).catch(() => [])).find(x => x.name && x.name !== '.')
  const [im, sm, mx] = await Promise.all([srv('_imaps._tcp'), srv('_submissions._tcp'), dns.resolveMx(domain).catch(() => [])]), top = [...mx].sort((a, b) => a.priority - b.priority)[0]?.exchange?.toLowerCase().replace(/\.$/, '') ?? '', k = MX.find(x => x[0].test(top))
  if (k?.[1] === 'Microsoft 365') return { name: k[1], ms: true, host: 'outlook.office365.com', port: 993, smtp: 'smtp.office365.com', smtpPort: 587 }; if (k?.[2]) return { name: k[1], host: k[2], port: 993, smtp: k[3], smtpPort: k[4] }
  if (im) return { name: domain, host: im.name, port: 993, smtp: sm?.name ?? im.name, smtpPort: 465 }; if (!top) return { none: true }
  const own = top.endsWith(domain) ? top : k ? top : 'mail.' + domain; return { name: k?.[1] ?? '', host: own, port: 993, smtp: own, smtpPort: 465, sure: false }
}
async function mail(d) {
  if (d.op === 'guess') return guessMail(d)
  try { box ??= await import('../commun/mail.js') } catch { throw new Error('Il manque les modules mail. Lance « npm install » dans le dossier YAK, puis relance le lanceur.') }
  const wrong = box.checkCall(d); if (wrong) throw new Error(wrong)
  return box.mailbox(d)
}

/** GitHub : le compte déjà utilisé par Git sur cet ordinateur. S'il n'y en a pas, Git ouvre lui-même la page de connexion GitHub. */
export const gitLogin = (run = spawn) => new Promise((ok, no) => {
  let out = ''; const p = run('git', ['credential', 'fill'], { windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }, stdio: ['pipe', 'pipe', 'ignore'] }), t = setTimeout(() => { p.kill(); no(new Error('Trop long. Recommence quand tu veux.')) }, 170_000)
  p.on('error', () => { clearTimeout(t); no(new Error('Git n’est pas installé sur cet ordinateur. Utilise une clé.')) }); p.stdout.on('data', b => { if (out.length < 10_000) out += b })
  p.on('close', () => { clearTimeout(t); const k = out.match(/^password=(gh[a-z]_\w+|github_pat_\w+)\r?$/m)?.[1]; k ? ok({ key: k }) : no(new Error('GitHub n’a pas donné d’accès. Recommence, ou utilise une clé.')) }); p.stdin.on('error', () => {}); p.stdin.end('protocol=https\nhost=github.com\n\n')
})
export function server(o) { return createServer(handler(o)) }
/** Le même service, branché sur un serveur existant : même adresse que YAK, donc ni port ni autorisation en plus */
const M = mcp(), T = finder()
/** Notification du système. Le texte passe en argument, jamais dans la commande. */
export const notify = (text, run = execFile) => { if (process.platform === 'darwin') run('osascript', ['-e', 'on run a', '-e', 'display notification (item 1 of a) with title "YAK"', '-e', 'end run', '--', String(text).slice(0, 220)], () => {}) }
/** Un service de cet ordinateur répond-il ? Seulement ses propres adresses. */
export async function home(url, get = fetch) {
  let u; try { u = new URL(url) } catch { return { ok: false, error: 'Adresse locale non reconnue' } } if (!/^https?:$/.test(u.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(u.hostname)) return { ok: false, error: 'Adresse locale non reconnue' }
  const t = performance.now(); try { const r = await get(u, { redirect: 'manual', signal: AbortSignal.timeout(10_000) }); await r.body?.cancel(); return { ok: r.status < 500, status: r.status, ms: Math.round(performance.now() - t), ...(r.status >= 500 && { error: `Erreur ${r.status}` }) } } catch (e) { return { ok: false, error: e?.name === 'TimeoutError' ? 'Pas de réponse à temps' : 'Service arrêté' } }
}
let W
/** Un seul veilleur par ordinateur, partagé entre toutes les pages ouvertes */
export const guard = root => W ??= watcher({ file: join(homedir(), '.yak-veille.json'), check, home, look: info, running: runOf, tell: t => notify(t), audit: async (u, o) => (await import('../commun/audit.js')).audit(u, o), auto: root && process.platform === 'darwin' ? startup({ home: homedir(), root }) : undefined,
  online: async () => { const { ping } = await import('../commun/check.js'); return (await Promise.all(['https://www.wikipedia.org', 'https://www.cloudflare.com'].map(u => ping(u, 8000)))).some(r => r.ok) } })
export function handler({ token, origins, port, base = '' }) {
  return async (q, s) => {
    // Retour d'un service après la connexion : une page ordinaire, reconnue par son numéro secret à usage unique
    if (q.method === 'GET' && q.url?.startsWith('/mcp/retour?') && [`127.0.0.1:${port()}`, `localhost:${port()}`].includes(q.headers.host)) { const r = await M.back(new URL(q.url, 'http://x').searchParams).catch(() => [400, 'Connexion refusée', 'Reviens dans YAK et recommence.']); s.writeHead(r[0], { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'content-security-policy': "default-src 'none'; style-src 'unsafe-inline'" }); return s.end(pageOf(r)) }
    const o = q.headers.origin, okOrigin = o && (origins.includes(o) || /^http:\/\/(localhost|127\.0\.0\.1):\d+$/.test(o))
    const send = (c, b) => { s.writeHead(c, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(okOrigin && { 'access-control-allow-origin': o, vary: 'origin' }) }); s.end(JSON.stringify(b)) }
    // L'en-tête Host bloque les sites qui feraient pointer leur nom vers cet ordinateur
    if (![`127.0.0.1:${port()}`, `localhost:${port()}`].includes(q.headers.host) || !okOrigin) return send(403, { error: 'Origine refusée' })
    if (q.method === 'OPTIONS') { s.writeHead(204, { 'access-control-allow-origin': o, 'access-control-allow-headers': 'authorization, content-type', 'access-control-allow-methods': 'POST', 'access-control-allow-private-network': 'true', 'access-control-max-age': '600', vary: 'origin' }); return s.end() }
    if (q.method !== 'POST') return send(405, { error: 'Méthode refusée' })
    if (!same((q.headers.authorization ?? '').replace(/^Bearer /, ''), token)) return send(401, { error: 'Code du lanceur incorrect' })
    let body = ''; q.setEncoding('utf8') // sinon un accent coupé entre deux paquets est abîmé
    try { for await (const c of q) { body += c; if (body.length > (q.url === '/ia' ? 4_000_000 : q.url === '/copies/garder' ? 60_000_000 : q.url === '/mail' ? 22_000_000 : q.url === '/pdf' || q.url === '/veille' || q.url === '/radar/projet' ? 2_000_000 : /^\/(mcp|compte)\//.test(q.url) ? 60_000 : 10_000)) return send(413, { error: 'Demande trop longue' }) } const d = JSON.parse(body || '{}')
      if (q.url === '/ping') return send(200, { ok: true })
      if (q.url === '/info') return send(200, await info(d.path))
      if (q.url === '/start') return send(200, start(d.path, d.script))
      if (q.url === '/lancer') return send(200, launch({ id: d.id, name: d.name, path: d.path, repo: d.repo, run: d.script, expo: d.expo }))
      if (q.url === '/api') return send(200, await api(d))
      if (q.url === '/check') return send(200, await check(d))
      if (q.url === '/diagnostic') return send(200, await guard().diagnose(d.id))
      if (q.url === '/veille') return send(200, await guard().sync(d))
      if (q.url === '/radar') return send(200, await watchAll().scan(d.known, d.fresh === true))
      if (q.url === '/radar/projet') return send(200, await watchAll().care(String(d.what ?? ''), d))
      if (q.url === '/radar/version') return send(200, await watchAll().version(String(d.path ?? '')))
      if (q.url === '/radar/ouvrir') return send(200, await watchAll().open(String(d.path ?? ''), String(d.app ?? '')))
      if (q.url === '/radar/journal') return send(200, await watchAll().log(String(d.id ?? '')))
      if (q.url === '/page') return send(200, await page(d))
      if (q.url === '/icone') return send(200, await icon(d))
      if (q.url === '/abonnes') return send(200, await fansOf(d))
      if (q.url === '/journal') { let t = ''; try { t = readFileSync(join(homedir(), 'Library', 'Logs', 'YAK.log'), 'utf8').slice(-20_000) } catch { /* lancé dans une fenêtre */ } return send(200, { lines: mask(t).split('\n').filter(Boolean).slice(-80) }) }
      if (q.url === '/apercu') return send(200, await look(d))
      if (q.url === '/image') return send(200, await image(d))
      if (q.url === '/site') return send(200, await site(d))
      if (q.url === '/pdf') return send(200, await pdf(d))
      if (q.url === '/mail') return send(200, await mail(await access().mail(d)))
      // Sans liste, la recherche couvre tous les dossiers de code que le radar connaît
      if (q.url === '/acces/chercher') return send(200, { list: await access().find(Array.isArray(d.dirs) && d.dirs.length && d.only ? d.dirs : [...new Set([...(Array.isArray(d.dirs) ? d.dirs : []), ...(await watchAll().scan(d.dirs)).list.map(x => x.path)])]) })
      if (q.url === '/copies/garder') return send(200, shelf().keep(d))
      if (q.url === '/copies/liste') return send(200, shelf().list())
      if (q.url === '/copies/lire') return send(200, shelf().read(d.name))
      if (q.url === '/copies/ouvrir') { if (!shelf().exists()) throw new Error('Aucune copie pour l’instant'); execFile(WIN ? 'explorer' : process.platform === 'darwin' ? 'open' : 'xdg-open', [shelf().dir], () => {}); return send(200, { ok: true }) }
      if (q.url === '/acces/liens') return send(200, await webs().scan((await watchAll().scan(d.dirs)).list.map(x => ({ path: x.path, name: x.name })), { hosts: Array.isArray(d.hosts) ? d.hosts.filter(h => typeof h === 'string').slice(0, 60) : [], fresh: d.fresh === true }))
      if (q.url === '/acces/suivi') return send(200, await once('f:' + (d.id ?? JSON.stringify(d.x ?? '').length + String(d.x?.ref)), d.fresh === true, () => access().flow(d)))
      if (q.url === '/acces/detail') return send(200, await once(`d:${d.id ?? d.x?.ref}:${d.table}:${d.by}:${d.errors === true}`, d.fresh === true, () => access().detail(d)))
      if (q.url === '/acces/autos') return send(200, { at: new Date().toISOString(), list: await autos(Array.isArray(d.dirs) ? d.dirs : [], d.fresh === true) })
      if (q.url === '/acces/fiche') return send(200, await once('p:' + inHome(d.path), d.fresh === true, () => sheet(inHome(d.path))))
      if (q.url === '/acces/lire') return send(200, await access().look(d))
      if (q.url === '/acces/lignes') return send(200, await access().rows(d))
      if (q.url === '/acces/stripe') return send(200, await access().stripe(d))
      if (q.url === '/ia') { const FLOW = {}, r = await ia(d, stop => s.on('close', () => { if (!s.writableEnded) stop() }), d.body?.stream ? r => { s.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no', 'x-content-type-options': 'nosniff', ...(okOrigin && { 'access-control-allow-origin': o, vary: 'origin' }) }); s.flushHeaders(); r.on('error', () => s.destroy()); r.pipe(s); return FLOW } : undefined); return r === FLOW ? undefined : send(200, r) }
      if (q.url === '/compte/start') return send(200, await M.account(d, `http://localhost:${port()}${base}/mcp/retour`))
      if (q.url === '/compte/frais') return send(200, await M.renew(d))
      if (q.url === '/compte/trouver') return send(200, await T.find(d))
      if (q.url === '/compte/prendre') return send(200, T.take(d))
      if (q.url === '/compte/github') return send(200, await gitLogin())
      if (q.url === '/mcp/start') return send(200, await M.start(d, `http://localhost:${port()}${base}/mcp/retour`))
      if (q.url === '/mcp/result') return send(200, await M.result(d))
      if (q.url === '/mcp/tools') return send(200, await M.tools(d))
      if (q.url === '/mcp/call') return send(200, await M.call(d))
      if (q.url === '/stop') return send(200, stop(d.path))
      send(404, { error: 'Inconnu' })
    } catch (e) { send(400, { error: e.message }) }
  }
}
