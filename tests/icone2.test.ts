import test from 'node:test'
import assert from 'node:assert/strict'
import { backOf, iconDue } from '../src/lib/icone.ts'
test('icône : à lire si elle manque, si l’adresse change, ou au bout d’un mois', () => {
  const now = Date.parse('2026-12-29'), p = (x: object) => ({ id: 'a', name: 'A', url: 'https://x.fr/', ...x }) as never, ic = { of: 'https://x.fr/', src: '', at: '2026-12-20' }
  assert.ok(iconDue(p({}), now)); assert.ok(!iconDue(p({ icon: ic }), now)); assert.ok(iconDue(p({ icon: { ...ic, of: 'https://y.fr/' } }), now)); assert.ok(iconDue(p({ icon: { ...ic, at: '2026-11-01' } }), now)); assert.ok(!iconDue(p({ url: '' }), now)); assert.ok(!iconDue(p({ by: 'Paul' }), now))
})
test('icône : un logo blanc détouré reçoit un fond foncé', () => {
  const px = (l: number[][]) => new Uint8ClampedArray(l.flat()); assert.equal(backOf(px([[255, 255, 255, 255], [0, 0, 0, 0]])).back, '#1D1D1F'); assert.deepEqual(backOf(px([[255, 0, 0, 255], [0, 0, 0, 0]])), { clear: true, back: '#FFFFFF' }); assert.equal(backOf(px([[255, 255, 255, 255], [255, 255, 255, 255]])).back, '#FFFFFF')
})
