import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { copies, thin } from '../lanceur/copies.mjs'
test('copies : écrites, sans doublon, relues, noms contrôlés', () => {
  const dir = join(mkdtempSync(join(tmpdir(), 'yak-')), 'YAK sauvegardes'); let t = new Date('2027-01-02T10:00:00'); const c = copies({ dir, now: () => t }), D = n => ({ app: 'yak', data: { projects: [{ id: 'a' }], notes: Array.from({ length: n }, (_, i) => ({ id: 'n' + i, body: 'é' })) } })
  assert.equal(c.list().list.length, 0); const a = c.keep(D(3)); assert.equal(a.n, 4); t = new Date('2027-01-02T10:05:00'); assert.ok(c.keep(D(3)).same); assert.ok(copies({ dir, now: () => t }).keep(D(3)).same); c.keep(D(4)); const l = c.list().list; assert.deepEqual(l.map(x => x.n), [5, 4]); assert.equal(JSON.parse(c.read(l[0].name).text).data.notes.length, 4); assert.equal(statSync(join(dir, l[0].name)).mode & 0o077, 0); assert.ok(!readdirSync(dir).some(f => f.endsWith('.tmp')))
  for (const n of ['../x', 'yak-2027-01-02-100000-4.json/../../a', '', null]) assert.throws(() => c.read(n), /non reconnue/); for (const x of [{}, { app: 'yak' }, { app: 'yak', data: [] }, { app: 'autre', data: { projects: [] } }]) assert.throws(() => c.keep(x), /incomplète/); assert.ok(readFileSync(join(dir, l[1].name), 'utf8').includes('é'))
})
test('copies : le rangement garde les récentes, une par jour, une par mois, et la plus remplie', () => {
  const now = new Date('2027-01-02T20:00:00Z'), L = []; for (let d = 0; d < 400; d++) for (let h = 0; h < 4; h++) { const at = new Date(+now - d * 864e5 - h * 36e5 * 3).toISOString(); L.push({ name: at, at, n: d === 5 && h === 0 ? 3 : 800 + h }) }
  const gone = new Set(thin(L, now)), left = L.filter(x => !gone.has(x.name)); assert.ok(left.length < 110, left.length); assert.ok(L.slice(0, 12).every(x => !gone.has(x.name))); const day = new Date(+now - 5 * 864e5).toISOString().slice(0, 10); assert.ok(left.filter(x => x.at.startsWith(day)).some(x => x.n > 800)); assert.ok(left.some(x => Date.parse(x.at) < +now - 200 * 864e5)); assert.ok(!left.some(x => Date.parse(x.at) < +now - 380 * 864e5))
})
