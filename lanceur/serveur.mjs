/* YAK prêt à l'emploi : la page et le lanceur dans un seul programme, sans installation et sans rien écrire sur le disque.
   Écoute seulement cet ordinateur. Les réglages viennent de .env.local, rien n'est gravé dans les fichiers livrés. */
import { createHash } from 'node:crypto'
import { createServer } from 'node:http'
import { execFile, execFileSync, spawn } from 'node:child_process'
import { createReadStream, existsSync, readdirSync, readFileSync, rmSync, statfsSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { extname, join, normalize, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { handler, loadConfig, server as launcher, stopAll, guard, HOME, patrol, pulse } from './lanceur.mjs'

const BORN = new Date().toISOString()
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.wasm': 'application/wasm', '.gz': 'application/gzip' }
/** Seules les lignes VITE_ vont dans la page : le reste de .env.local ne sort jamais */
export const envOf = txt => Object.fromEntries(txt.split(/\r?\n/).flatMap(l => { const m = l.match(/^\s*(VITE_\w+)\s*=\s*(.*?)\s*$/); return m ? [[m[1], m[2].replace(/^(["'])(.*)\1$/, '$2')]] : [] }))
export const readEnv = f => { try { return envOf(readFileSync(f, 'utf8')) } catch { return {} } }
/** Place libre en Mo, ou rien si le système ne le dit pas */
export const freeMb = p => { try { const s = statfsSync(p); return Math.floor(s.bavail * s.bsize / 1e6) } catch { return undefined } }

export function app({ dir, env, token, port, version = '', onStop = () => {} }) {
  const root = resolve(dir), run = handler({ token, origins: [], port, base: '/__yak/l' }), hosts = () => [`localhost:${port()}`, `127.0.0.1:${port()}`, `[::1]:${port()}`]
  return (q, r) => {
    const end = (c, type, b, x = {}) => { r.writeHead(c, { 'content-type': type, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'x-frame-options': 'DENY', 'referrer-policy': 'strict-origin-when-cross-origin', ...x }); r.end(q.method === 'HEAD' ? undefined : b) }, json = (c, b) => end(c, 'application/json', JSON.stringify(b))
    // Une page d'un autre site ne peut pas se faire passer pour YAK
    if (!hosts().includes(q.headers.host ?? '')) return json(403, { error: 'Adresse refusée' })
    const path = (q.url ?? '/').split('?')[0]
    if (path === '/__yak/lanceur') return q.method === 'GET' && q.headers['sec-fetch-site'] === 'same-origin' ? json(200, { token }) : json(403, {})
    if (path === '/__yak/etat') return json(200, { yak: true, version: version && typeof version === 'function' ? version() : version, pid: process.pid, since: BORN, fond: !!process.env.YAK_FOND })
    if (path === '/__yak/arret') { if (q.method !== 'POST' || q.headers.authorization !== 'Bearer ' + token) return json(403, {}); json(200, { ok: true }); return void setTimeout(onStop, 60) }
    if (path.startsWith('/__yak/l/')) { q.url = q.url.slice('/__yak/l'.length); return run(q, r) }
    if (q.method !== 'GET' && q.method !== 'HEAD') return json(405, { error: 'Méthode refusée' })
    let file; try { file = normalize(join(root, decodeURIComponent(path))) } catch { return json(400, { error: 'Adresse illisible' }) }
    if (file !== root && !file.startsWith(root + sep)) return json(403, { error: 'Adresse refusée' })
    if (path === '/' || path === '/index.html') { let h; try { h = readFileSync(join(root, 'index.html'), 'utf8') } catch { return end(503, 'text/plain; charset=utf-8', 'YAK est en cours de mise à jour. Recharge dans un instant.') } const e = { DEV: true, PROD: false, MODE: 'poste', BASE_URL: '/', ...env() }; const code = `globalThis.__YAK=${JSON.stringify(e).replace(/</g, '\\u003c')}`
      // Même protection qu'en ligne : seul le code de YAK s'exécute, plus la ligne de réglages reconnue à son empreinte
      return end(200, TYPES['.html'], h.replace(/<head[^>]*>/, m => `${m}<script>${code}</script>`), { 'content-security-policy': `script-src 'self' 'sha256-${createHash('sha256').update(code).digest('base64')}' 'wasm-unsafe-eval' https://accounts.google.com; object-src 'none'; base-uri 'self'; frame-ancestors 'none'` }) }
    let s; try { s = statSync(file) } catch { /* absent */ } if (!s?.isFile()) return json(404, { error: 'Introuvable' })
    r.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream', 'content-length': s.size, 'x-content-type-options': 'nosniff', 'cache-control': path.startsWith('/assets/') ? 'public, max-age=31536000, immutable' : 'no-cache' }); if (q.method === 'HEAD') return r.end()
    createReadStream(file).on('error', () => r.destroy()).pipe(r)
  }
}

const sh = (c, a) => { try { return execFileSync(c, a, { encoding: 'utf8', windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] }) } catch { return '' } }, WIN = process.platform === 'win32', wait = ms => new Promise(ok => setTimeout(ok, ms))
export const openUrl = u => { if (process.env.YAK_SANS_NAVIGATEUR) return; WIN ? execFile('cmd', ['/c', 'start', '', u], () => {}) : execFile(process.platform === 'darwin' ? 'open' : 'xdg-open', [u], () => {}) }
/** Ancienne version (Vite) lancée depuis ce même dossier : on l'arrête, jamais un autre programme */
function oldVite(root, port) {
  if (!WIN) return false; const pid = Number(sh('netstat', ['-ano', '-p', 'TCP']).split('\n').find(l => l.includes('LISTENING') && new RegExp(`[:.]${port}\\s`).test(l))?.trim().split(/\s+/).at(-1)) || Number(sh('netstat', ['-ano', '-p', 'TCPv6']).split('\n').find(l => l.includes(`:${port} `))?.trim().split(/\s+/).at(-1)); if (!pid || pid === process.pid) return false
  const line = sh('powershell', ['-NoProfile', '-Command', `(Get-CimInstance Win32_Process -Filter 'ProcessId=${pid}').CommandLine`]).toLowerCase().replaceAll('\\', '/'); if (!line.includes('vite') || !line.includes(root.toLowerCase().replaceAll('\\', '/'))) return false
  sh('taskkill', ['/PID', String(pid), '/T', '/F']); return true
}
async function main() {
  const here = resolve(fileURLToPath(import.meta.url), '..'), root = resolve(here, '..'), dir = join(here, 'app'), envFile = join(root, '.env.local'), PORT = Number(process.env.YAK_PORT) || 5173, url = `http://localhost:${PORT}/`, again = process.argv.includes('--suite')
  const versionNow = () => { try { return JSON.parse(readFileSync(join(here, 'version.json'), 'utf8')).version } catch { return '' } }, version = versionNow(), cfg = loadConfig(join(homedir(), '.yvpro-lanceur.json')), env = readEnv(envFile)
  if (!existsSync(join(dir, 'index.html'))) { console.log('Il manque le dossier « poste/app ». Remets tous les fichiers du zip, puis relance.'); process.exit(1) }
  console.log(`YAK ${version}`); console.log(env.VITE_SUPABASE_URL ? `Base reliée : ${new URL(env.VITE_SUPABASE_URL).host}` : 'Aucune base reliée : tes données restent dans ton navigateur.')
  const free = freeMb(root); if (free !== undefined && free < 1000) console.log(`\nAttention, disque presque plein : il reste ${free} Mo. L’ordinateur et ton navigateur vont ralentir ou perdre des données.\nVide la Corbeille et le dossier Téléchargements, ou ouvre ${WIN ? 'Paramètres, Système' : 'Réglages Système, Général'}, Stockage.\n`)
  // Fichiers d'une version précédente, remplacés par celle-ci
  try { const keep = new Set(JSON.parse(readFileSync(join(here, 'version.json'), 'utf8')).assets); if (keep.size) for (const f of readdirSync(join(dir, 'assets'))) if (!keep.has(f)) rmSync(join(dir, 'assets', f)) } catch { /* rien à ranger */ }
  const state = async () => { try { const j = await (await fetch(url + '__yak/etat', { signal: AbortSignal.timeout(1500) })).json(); return j.yak ? j : null } catch { return null } }, still = await state()
  // Relancé juste après une fermeture : l'ancien service finit de s'éteindre, on vérifie avant de conclure
  if (still) await wait(900); const was = still && await state()
  if (was) { if (was.pid && was.version === version && !again) { console.log('YAK est déjà ouvert : je rouvre la page.'); openUrl(url); return setTimeout(() => process.exit(0), 500) } await fetch(url + '__yak/arret', { method: 'POST', headers: { authorization: 'Bearer ' + cfg.token } }).catch(() => {}); await wait(900) } else if (oldVite(root, PORT)) { console.log('Une ancienne version tournait encore : je la ferme.'); await wait(1200) }
  const list = []; let old; const bye = code => { stopAll(); for (const s of [...list, old]) s?.close(); setTimeout(() => process.exit(code), 250) }, on = app({ dir, env: () => readEnv(envFile), token: cfg.token, port: () => PORT, version: versionNow, onStop: () => bye(0) })
  for (const [i, host] of ['127.0.0.1', '::1'].entries()) await new Promise(ok => { const s = createServer(on); s.on('error', e => { if (i === 0) { console.log(e.code === 'EADDRINUSE' ? `Un autre programme utilise l’adresse ${url}. Ferme-le, puis relance.` : e.message); process.exit(1) } ok() }); s.listen(PORT, host, () => { list.push(s); ok() }) })
  // Le code du lanceur reste aussi joignable depuis la version en ligne de YAK
  old = launcher({ token: cfg.token, origins: cfg.origins ?? [], port: () => 4747 }); old.on('error', () => {}); old.listen(4747, '127.0.0.1')
  // Les sites restent surveillés tant que YAK tourne, même sans page ouverte
  HOME.scripts = join(root, 'lanceurs'); const veille = guard(root); if (veille.sites.length) { veille.start(); console.log(`\n${veille.sites.length} site${veille.sites.length > 1 ? 's et projets' : ''} sous surveillance.`) }
  console.log(`\nYAK est ouvert : ${url}${process.env.YAK_FOND ? '' : '\nGarde cette fenêtre ouverte. Ferme-la pour arrêter.'}${cfg.origins?.length ? `\n\nCode du lanceur pour YAK en ligne : ${cfg.token}` : ''}`); if (!again) openUrl(url)
  const round = () => void patrol(t => veille.say(t)).catch(e => console.error('Accès aux bases non relus : ' + e.message)); setTimeout(round, 15 * 60_000).unref(); setInterval(round, 12 * 36e5).unref()
  const beat = () => void pulse(t => veille.say(t)).catch(() => {}); setTimeout(beat, 20 * 60_000).unref(); setInterval(beat, 3 * 36e5).unref()
  // Une erreur isolée ne ferme pas YAK
  process.on('uncaughtException', e => console.error(e.message)); process.on('unhandledRejection', e => console.error(e?.message ?? e)); for (const s of ['SIGINT', 'SIGTERM', 'SIGHUP', 'SIGBREAK']) process.on(s, () => { if (s === 'SIGHUP' && process.env.YAK_FOND) return; bye(0) })
  // Nouvelle version déposée dans le dossier : le service redémarre seul, la page se recharge
  setInterval(() => { const v = versionNow(); if (v && v !== version) { console.log(`Mise à jour vers YAK ${v}…`); bye(75) } }, 5000).unref()
}
if (process.argv[1] && /serveur\.mjs$/.test(process.argv[1])) main()
