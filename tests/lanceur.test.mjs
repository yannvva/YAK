import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { request } from 'node:http'
import { info, server, stopAll } from '../lanceur/lanceur.mjs'

const wait = ms => new Promise(r => setTimeout(r, ms))
test('lanceur : sécurité, démarrage, arrêt', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'yv ')), T = 'a'.repeat(48), O = 'https://demo.web.app'
  mkdirSync(join(dir, 'node_modules')); writeFileSync(join(dir, 'package.json'), JSON.stringify({ name: 'x', version: '1.2.3', scripts: { dev: 'node s.js', 'a; rm': 'x' } })); writeFileSync(join(dir, 's.js'), "console.log('Local: http://localhost:5999/');setInterval(()=>{},1e3)")
  let port; const s = server({ token: T, origins: [O], port: () => port }); await new Promise(r => s.listen(0, '127.0.0.1', r)); port = s.address().port
  const call = (url, body, h = {}, method = 'POST') => new Promise((ok, ko) => { const q = request({ host: '127.0.0.1', port, path: url, method, headers: { origin: O, authorization: 'Bearer ' + T, ...h } }, r => { let b = ''; r.on('data', c => b += c); r.on('end', () => ok({ s: r.statusCode, h: r.headers, b: b && JSON.parse(b) })) }); q.on('error', ko); q.end(body && JSON.stringify(body)) })
  try {
    assert.equal((await call('/ping', {})).s, 200)
    assert.equal((await call('/ping', {}, { authorization: 'Bearer faux' })).s, 401)
    assert.equal((await call('/ping', {}, { origin: 'https://evil.com' })).s, 403); assert.equal((await call('/ping', {}, { host: 'evil.com' })).s, 403)
    const pre = await call('/start', null, { origin: 'https://evil.com' }, 'OPTIONS'); assert.equal(pre.s, 403); assert.equal(pre.h['access-control-allow-origin'], undefined)
    const i = await call('/info', { path: dir }); assert.deepEqual(i.b.scripts, ['dev']); assert.equal(i.b.version, '1.2.3')
    for (const [path, script] of [[dir, 'a; rm'], [dir, 'nope'], ['relatif', 'dev'], ['/nexiste/pas', 'dev'], [dir + '"', 'dev']]) assert.equal((await call('/start', { path, script })).s, 400)
    assert.equal((await call('/start', { path: dir, script: 'dev' })).b.running, true)
    let x; for (let k = 0; k < 40; k++) { await wait(150); x = await info(dir); if (x.run.url) break }
    assert.equal(x.run.url, 'http://localhost:5999/'); await call('/stop', { path: dir }); for (let k = 0; k < 20 && (await info(dir)).run.running; k++) await wait(100)
    assert.equal((await info(dir)).run.running, false)
  } finally { stopAll(); s.close() }
})
import { page, site } from '../lanceur/lanceur.mjs'
import { privateIp } from '../commun/check.js'
import * as L from '../lanceur/lire.mjs'
const net = pages => async u => { const b = pages[u] ?? (u.endsWith('/robots.txt') ? '' : null); return b === null ? new Response('', { status: 404 }) : new Response(typeof b === 'string' ? b : b.body, { headers: { 'content-type': b.type ?? (u.endsWith('robots.txt') ? 'text/plain' : 'text/html; charset=utf-8') } }) }, pub = async () => [{ address: '93.184.216.34' }]
test('collecte : fiches, cartes, calendrier et page suivante', async () => {
  const P = { 'https://a.fr/agenda': '<title>Agenda</title><main>' + 'texte utile '.repeat(30) + '<ul><li><h3>Bal</h3><p>5 février 2027, 21h30, 8 €</p><a href="/agenda/bal">voir</a></li><li><h3>Expo</h3><time datetime="2027-03-01T10:00">x</time></li></ul><a rel="next" href="/agenda?p=2">suite</a></main>', 'https://a.fr/c.ics': { type: 'text/calendar', body: 'BEGIN:VCALENDAR\nBEGIN:VEVENT\nDTSTART:20270115\nSUMMARY:Marché\nEND:VEVENT\nEND:VCALENDAR' } }
  const r = await page({ url: 'https://a.fr/agenda', now: '2026-12-29' }, net(P), pub, () => { throw new Error('inutile') }); assert.deepEqual(r.events.map(e => [e.title, e.d, e.t, e.price]), [['Bal', '2027-02-05', '21:30', 8], ['Expo', '2027-03-01', '10:00', undefined]]); assert.equal(r.next, 'https://a.fr/agenda?p=2'); assert.equal(r.more[0].url, 'https://a.fr/agenda/bal')
  assert.equal((await page({ url: 'webcal://a.fr/c.ics' }, net(P), pub)).events[0].title, 'Marché')
})
test('collecte : une page vide est ouverte dans le navigateur, une page interdite jamais', async () => {
  const P = { 'https://a.fr/e': '<title>App</title><div id="root"></div><script src="/a.js"></script>' }; let n = 0
  const r = await page({ url: 'https://a.fr/e', now: '2026-12-29' }, net(P), pub, async () => (n++, '<main><article><h3>Concert</h3><time datetime="2027-02-03T20:30">x</time><p>' + 'Une belle soirée. '.repeat(30) + '</p></article></main>')); assert.equal(n, 1); assert.equal(r.js, true); assert.equal(r.events[0].title, 'Concert')
  assert.match((await page({ url: 'https://a.fr/e' }, net(P), pub, async () => { throw new Error('pas de navigateur') })).thin, /pas de navigateur/)
  await assert.rejects(page({ url: 'https://a.fr/e' }, net({ ...P, 'https://a.fr/robots.txt': 'User-agent: *\nDisallow: /' }), pub, async () => { n = 99 }), /demande de ne pas lire/); assert.equal(n, 1)
  await assert.rejects(page({ url: 'https://a.fr/e' }, net(P), async () => [{ address: '192.168.1.4' }]), /pages publiques/)
})
test('dates françaises et dates impossibles', () => { assert.deepEqual(L.frWhen('samedi 12 janvier à 20h30', '2026-12-29'), { d: '2027-01-12', t: '20:30' }); assert.equal(L.frWhen('31/02/2027', '2026-12-29'), null); assert.deepEqual(L.when('2027-07-01T18:00:00Z'), { d: '2027-07-01', t: '20:00' }) })
import { app, envOf } from '../lanceur/serveur.mjs'
test('service prêt : réglages publics seulement, dossier fermé, autre site refusé', async () => {
  assert.deepEqual(envOf('VITE_A=1\nSECRET=x\nVITE_B="deux mots"\r\n#VITE_C=3\n'), { VITE_A: '1', VITE_B: 'deux mots' })
  const http = await import('node:http'), { mkdtempSync, mkdirSync: md, writeFileSync: wf } = await import('node:fs'), { tmpdir: tt } = await import('node:os'), { join: jj } = await import('node:path'), base = mkdtempSync(jj(tt(), 'yak-')), dir = jj(base, 'app'); md(dir); wf(jj(dir, 'index.html'), '<html><head></head></html>'); wf(jj(base, 'secret.txt'), 'x')
  let port = 0, stopped = 0; const s = http.createServer(app({ dir, env: () => ({ VITE_A: '</script>' }), token: 'jeton', port: () => port, version: '1', onStop: () => { stopped++ } })); await new Promise(ok => s.listen(0, '127.0.0.1', ok)); port = s.address().port
  const get = (path, h = {}, method = 'GET') => new Promise(ok => { const r = http.request({ host: '127.0.0.1', port, path, method, headers: { host: `localhost:${port}`, ...h } }, x => { let b = ''; x.on('data', c => { b += c }); x.on('end', () => ok({ s: x.statusCode, b, csp: x.headers['content-security-policy'] })) }); r.end() })
  const home = await get('/'); assert.equal(home.s, 200); assert.match(home.csp, /script-src 'self' 'sha256-/); assert.ok(!/script-src[^;]*unsafe-inline/.test(home.csp)); assert.match(home.b, /__YAK=/); assert.ok(!home.b.includes('"</script>"')); assert.equal((await get('/../secret.txt')).s, 403); assert.equal((await get('/%2e%2e/secret.txt')).s, 403); assert.equal((await get('/', { host: 'mechant.fr' })).s, 403)
  assert.equal((await get('/__yak/lanceur')).s, 403); assert.equal((await get('/__yak/lanceur', { 'sec-fetch-site': 'same-origin' })).s, 200); assert.equal((await get('/__yak/arret', {}, 'POST')).s, 403); assert.equal((await get('/__yak/arret', { authorization: 'Bearer jeton' }, 'POST')).s, 200); await new Promise(ok => setTimeout(ok, 120)); assert.equal(stopped, 1); s.close()
})

import { gitLogin } from '../lanceur/lanceur.mjs'
import { EventEmitter } from 'node:events'
test('GitHub : seul un vrai accès GitHub est repris de Git', async () => {
  const fake = out => () => { const p = new EventEmitter(); p.stdout = new EventEmitter(); p.stdin = Object.assign(new EventEmitter(), { end() { setTimeout(() => { p.stdout.emit('data', out); p.emit('close') }) } }); p.kill = () => {}; return p }
  assert.deepEqual(await gitLogin(fake('protocol=https\nusername=y\npassword=gho_abc123\n')), { key: 'gho_abc123' }); await assert.rejects(gitLogin(fake('password=motdepasse\n')), /pas donné/)
})
import { guessMail } from '../lanceur/lanceur.mjs'
import { checkCall } from '../commun/mail.js'
test('boîte mail : serveurs trouvés par le domaine, ports sûrs seulement', async () => {
  const dns = (mx, srv = {}) => ({ resolveMx: async () => mx ? [{ exchange: mx, priority: 1 }] : Promise.reject(new Error('x')), resolveSrv: async n => srv[n.split('.').slice(0, 2).join('.')] ?? [] })
  const g = (mx, srv) => guessMail({ domain: 'rytu.fr' }, dns(mx, srv)); assert.equal((await g('mx1.mail.ovh.net')).host, 'ssl0.ovh.net'); assert.equal((await g('aspmx.l.google.com')).host, 'imap.gmail.com'); assert.equal((await g('rytu-fr.mail.protection.outlook.com')).ms, true); assert.deepEqual(await g(null), { none: true })
  const o = await g('mail.rytu.fr'); assert.equal(o.host, 'mail.rytu.fr'); assert.equal(o.sure, false); assert.equal((await g('mx.x.fr', { '_imaps._tcp': [{ name: 'imap.x.fr' }] })).host, 'imap.x.fr'); await assert.rejects(guessMail({ domain: '../x' }, dns()))
  const c = p => checkCall({ op: 'test', host: 'a.fr', port: p, user: 'a', pass: 'b' }); assert.equal(c(993), undefined); assert.equal(c(143), undefined); assert.ok(c(25))
})

test('lecture d’un site : une redirection vers cet ordinateur ou la box n’est jamais suivie', async () => {
  const vu = [], get = async u => { vu.push(String(u)); return String(u).startsWith('https://a.fr') ? new Response('', { status: 302, headers: { location: 'http://box.a.fr/admin' } }) : new Response('<html>secret</html>', { headers: { 'content-type': 'text/html' } }) }
  const find = async h => [{ address: h === 'box.a.fr' ? '192.168.1.1' : '93.184.216.34' }]
  await assert.rejects(site({ url: 'https://a.fr' }, get, find), /ne répond pas/); assert.ok(!vu.some(u => u.includes('box')))
  const ok = await site({ url: 'https://b.fr' }, async () => new Response('<title>B</title>contact@b.fr', { headers: { 'content-type': 'text/html' } }), find); assert.equal(ok.title, 'B')
  for (const ip of ['::ffff:127.0.0.1', '::ffff:7f00:1', '::ffff:c0a8:101', '64:ff9b::7f00:1', '::1']) assert.ok(privateIp(ip), ip); for (const ip of ['::ffff:5db8:d822', '93.184.216.34', '2606:4700::1111']) assert.ok(!privateIp(ip), ip)
})
