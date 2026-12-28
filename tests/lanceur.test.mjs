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
