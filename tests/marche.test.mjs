import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { app } from '../lanceur/serveur.mjs'
test('démarrage : script valide, à part du Terminal, relance limitée', () => { if (process.platform !== 'win32') execFileSync('bash', ['-n', 'lancer-yak.command']); const t = readFileSync('lancer-yak.command', 'utf8'); for (const x of ['setsid', "trap '' HUP", 'XPC_SERVICE_NAME', 'chutes -ge 3']) assert.ok(t.includes(x), x) })
test('état et arrêt : lisibles ici, arrêt seulement avec le code', async () => { let off = 0; const s = createServer(app({ dir: '.', env: () => ({}), token: 'x'.repeat(40), port: () => s.address().port, version: '1', onStop: () => off++ })); await new Promise(r => s.listen(0, '127.0.0.1', r)); const u = `http://127.0.0.1:${s.address().port}/__yak/`, j = await (await fetch(u + 'etat')).json(); assert.ok(j.yak && j.since && typeof j.fond === 'boolean'); assert.equal((await fetch(u + 'arret', { method: 'POST' })).status, 403); assert.equal((await fetch(u + 'arret', { method: 'POST', headers: { authorization: 'Bearer ' + 'x'.repeat(40) } })).status, 200); await new Promise(r => setTimeout(r, 120)); assert.equal(off, 1); s.close() })
