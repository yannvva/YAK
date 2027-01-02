/* Petit visuel d'un projet : sa page d'accueil photographiée par le navigateur de l'ordinateur, dans un profil vide. L'image reste sur le disque, elle n'est ni copiée ni envoyée. */
import { spawn } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'
import { isIP } from 'node:net'

const PRIVATE = ['localhost', '*.localhost', '*.local', '*.lan', '*.internal', '0.*', '10.*', '127.*', '169.254.*', '192.168.*', ...Array.from({ length: 16 }, (_, i) => `172.${16 + i}.*`), '[*]'].map(h => `MAP ${h} ~NOTFOUND`).join(' , ')
/** La page à montrer : celle qui tourne sur cet ordinateur d'abord, sinon le site public */
export function target(ports, url) {
  const p = (ports ?? []).filter(x => x.title && !(x.http >= 400)).sort((a, b) => a.port - b.port)[0]; if (p) return { url: `http://localhost:${p.port}/`, here: true, title: p.title }
  let u; try { u = new URL(url) } catch { return null } return /^https?:$/.test(u.protocol) && !u.username && u.hostname.includes('.') && !isIP(u.hostname.replace(/[[\]]/g, '')) && !/\.(local|lan|internal|localhost)$/.test(u.hostname) ? { url: u.origin + u.pathname, here: false } : null
}
let line = Promise.resolve()
export function previews({ dir = join(homedir(), '.yak-apercus'), exe, run = shoot } = {}) {
  const at = k => join(dir, createHash('sha256').update(k).digest('hex').slice(0, 24)), kept = k => { try { const m = JSON.parse(readFileSync(at(k) + '.json', 'utf8')), b = readFileSync(at(k) + '.img'); return { ...m, data: `data:${m.type};base64,${b.toString('base64')}` } } catch { return null } }
  return { kept, async take(k, t) {
    const go = async () => { const bin = exe(); if (!bin) throw new Error('L’aperçu a besoin de Chrome ou d’Edge, introuvable sur cet ordinateur.'); const { data, type } = await run(bin, t); if (data.length < 5000) throw new Error('La page est restée blanche.'); mkdirSync(dir, { recursive: true, mode: 0o700 }); writeFileSync(at(k) + '.img', data, { mode: 0o600 }); writeFileSync(at(k) + '.json', JSON.stringify({ at: new Date().toISOString(), url: t.url, here: t.here, title: t.title, type }), { mode: 0o600 }); return kept(k) }
    const p = line.then(go, go); line = p.catch(() => {}); return p } }
}
/** Dirige le navigateur par un tube privé : aucun port ouvert. On attend que la page soit chargée, puis qu'elle se pose, même si elle garde une liaison en direct. */
async function shoot(bin, { url, here }) {
  const dir = mkdtempSync(join(tmpdir(), 'yak-vue-')), c = spawn(bin, ['--headless=new', '--remote-debugging-pipe', '--disable-gpu', '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking', '--mute-audio', '--deny-permission-prompts', '--hide-scrollbars', '--window-size=1280,800', '--lang=fr-FR', `--user-data-dir=${join(dir, 'profil')}`, ...(here ? [] : [`--host-resolver-rules=${PRIVATE}`]), ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])], { windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] }), wait = new Map(), rest = ms => new Promise(r => setTimeout(r, ms)); let n = 0, buf = '', dead; const fail = e => { dead ??= e; for (const w of wait.values()) w.no(dead); wait.clear() }
  c.on('error', () => fail(new Error('Le navigateur n’a pas pu s’ouvrir.'))); c.on('close', () => fail(new Error('Le navigateur s’est fermé trop tôt.'))); c.stdio[3].on('error', () => {}); c.stdio[4].on('error', () => {}); c.stdio[4].setEncoding('utf8'); c.stdio[4].on('data', t => { buf += t; for (let i; (i = buf.indexOf('\0')) >= 0;) { const m = buf.slice(0, i); buf = buf.slice(i + 1); try { const j = JSON.parse(m), w = wait.get(j.id); if (w) { wait.delete(j.id); j.error ? w.no(new Error(j.error.message)) : w.ok(j.result) } } catch { /* message illisible */ } } })
  const ask = (method, params = {}, sessionId) => dead ? Promise.reject(dead) : new Promise((ok, no) => { const id = ++n; wait.set(id, { ok, no }); c.stdio[3].write(JSON.stringify({ id, method, params, ...(sessionId && { sessionId }) }) + '\0') }), stop = setTimeout(() => fail(new Error('La page met trop de temps à s’afficher.')), 40_000)
  try {
    const { targetId } = await ask('Target.createTarget', { url: 'about:blank' }), { sessionId: s } = await ask('Target.attachToTarget', { targetId, flatten: true }); await ask('Emulation.setDeviceMetricsOverride', { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }, s)
    const nav = await ask('Page.navigate', { url }, s); if (nav.errorText) throw new Error('La page ne répond pas.'); for (let i = 0; i < 24; i++) { await rest(500); const r = await ask('Runtime.evaluate', { expression: 'document.readyState' }, s).catch(() => null); if (r?.result?.value === 'complete') break } await rest(3500)
    const { data } = await ask('Page.captureScreenshot', { format: 'jpeg', quality: 76 }, s); return { data: Buffer.from(data, 'base64'), type: 'image/jpeg' }
  } finally { clearTimeout(stop); dead ??= new Error('Terminé'); c.kill('SIGKILL'); setTimeout(() => { try { rmSync(dir, { recursive: true, force: true, maxRetries: 3 }) } catch { /* encore ouvert */ } }, 1500).unref?.() }
}
