import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { previews, target } from '../lanceur/apercu.mjs'
test('aperçu : bonne page, jamais une adresse privée donnée par la fiche', () => { assert.equal(target([{ port: 9000 }, { port: 8765, title: 'Office' }], 'https://x.fr').url, 'http://localhost:8765/'); assert.deepEqual(target([], 'https://x.fr/a?b=1'), { url: 'https://x.fr/a', here: false }); for (const u of ['http://127.0.0.1/', 'http://10.0.0.1', 'file:///etc/passwd', 'http://nas.local', 'https://a:b@x.fr', 'http://[::1]/', undefined]) assert.equal(target([], u), null, u) })
test('aperçu : image gardée, erreur claire', async () => { const dir = mkdtempSync(join(tmpdir(), 'ap-')), a = previews({ dir, exe: () => '/x', run: async () => ({ data: Buffer.alloc(9000, 1), type: 'image/jpeg' }) }); assert.equal(a.kept('p'), null); const r = await a.take('p', { url: 'http://localhost:1/', here: true }); assert.match(r.data, /^data:image\/jpeg;base64,/); assert.equal(a.kept('p').url, 'http://localhost:1/'); await assert.rejects(previews({ dir, exe: () => undefined }).take('q', {}), /Chrome/); await assert.rejects(previews({ dir, exe: () => '/x', run: async () => ({ data: Buffer.alloc(10), type: 'image/png' }) }).take('q', {}), /blanche/) })
