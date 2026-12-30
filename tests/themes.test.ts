import test from 'node:test'
import assert from 'node:assert/strict'
import { contrast, onColor, PALETTES, paletteVars } from '../src/theme.ts'
test('thèmes : le texte se lit sur chaque couleur, en clair et en sombre', () => {
  for (const [k, p] of Object.entries(PALETTES)) {
    const v = paletteVars(k)
    for (const c of p.c) assert.match(c, /^#[0-9A-F]{6}$/, k)
    for (const c of [v['--L'], v['--D']]) assert.ok(contrast(c, onColor(c)) >= 4.5, `${p.name} bouton ${c} ${contrast(c, onColor(c)).toFixed(2)}`)
    assert.ok(contrast(v['--Lt'], '#F2ECEA') >= 6 && contrast(v['--Dt'], '#2A292C') >= 6, p.name)
  }
  for (const n of ['Joker', 'Iron Man', 'Spider-Man', 'Shrek', 'Batman', 'Hulk']) assert.ok(Object.values(PALETTES).some(p => p.name === n), n)
})
