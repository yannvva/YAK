import test from 'node:test'
import assert from 'node:assert/strict'
import { ALL, BLOCKS, move, readBlocks, same, SHORT } from '../src/lib/dash.ts'
test('dashboard : le choix d’avant est repris, l’ordre se garde', () => {
  assert.deepEqual(readBlocks(null, null), SHORT); assert.deepEqual(readBlocks(null, 'cassé'), SHORT)
  assert.deepEqual(readBlocks(null, JSON.stringify(['demander', 'chiffres', 'priorites', 'agenda'])), SHORT)
  assert.deepEqual(readBlocks(null, JSON.stringify(ALL.filter(x => !['evolution', 'attente', 'dossiers'].includes(x)))), ALL)
  assert.deepEqual(readBlocks(null, JSON.stringify(['chiffres', 'bugs'])), ['chiffres', 'dossiers', 'bugs'])
  assert.deepEqual(readBlocks(JSON.stringify(['bugs', 'chiffres', 'constructor', 'bugs', 4]), null), ['bugs', 'chiffres'])
  const l = move(SHORT, 'agenda', -1); assert.equal(l[1], 'agenda'); assert.ok(!same(l, SHORT)); assert.equal(move(SHORT, 'chiffres', -1), SHORT); assert.equal(move(SHORT, SHORT.at(-1)!, 1), SHORT)
  // Les blocs d'origine remplissent des rangées entières de 12
  for (const set of [SHORT, ALL]) { let n = 0; for (const b of set) { n += BLOCKS[b][2]; assert.ok(n <= 12, b); if (n === 12) n = 0 } assert.equal(n, 0) }
})
