import test from 'node:test'
import assert from 'node:assert/strict'
import { gapOf, oneLine, quoteFromAi, reachOf } from '../src/lib/devis.ts'
import { depthOf } from '../src/lib/context.ts'
const own = { sirens: ['942067349'], names: ['DCR'] }, J = (o: object) => 'Voici : ' + JSON.stringify(o)
test('devis PDF : reçu d’un fournisseur ou fait par moi', () => {
  const base = { ref: 'E-778', date: '2026-12-20', end: '20/01/2027', total_ht: 1250, total_ttc: '1 500,00', lines: [{ t: 'Pose', q: 10, u: 'u', p: '45,00', v: 20 }, { t: 'Tableau', q: 1, u: 'u', p: 800, v: 20 }, { t: '' }] }
  const r = quoteFromAi(J({ ...base, seller: 'ELEC PLUS', seller_siren: '552 032 534', client: 'DCR', client_siren: '942067349' }), own)!
  assert.equal(r.got, true); assert.equal(r.client, 'ELEC PLUS'); assert.equal(r.siren, '552032534'); assert.equal(r.end, undefined); assert.equal(r.lines.length, 2); assert.equal(gapOf(r), 0)
  const m = quoteFromAi(J({ ...base, seller: 'DCR', client: 'Mairie de Marck', client_siren: '123456789' }), own)!; assert.equal(m.got, false); assert.equal(m.client, 'Mairie de Marck'); assert.equal(m.siren, undefined)
  assert.equal(quoteFromAi('pas de json', own), null)
})
test('devis PDF : écart signalé, total seul gardé, coordonnées relevées sur place', () => {
  const r = quoteFromAi(J({ client: 'X', total_ht: 1200, total_ttc: 1320, lines: [{ t: 'A', q: 1, p: 1100, v: 10 }] }), own)!; assert.equal(gapOf(r), -10000)
  const o = oneLine({ ...r, lines: [] }); assert.equal(o.lines[0].p, 120000); assert.equal(o.lines[0].v, 10)
  assert.deepEqual(reachOf('yann@dcr.fr contact@elecplus.fr 03 20 11 22 33 SIREN 552 032 534', ['yann@dcr.fr']), { email: 'contact@elecplus.fr', phone: '03 20 11 22 33' })
})
test('réflexion : rapide pour une question simple', () => { assert.equal(depthOf('bonjour', [], false), undefined); assert.ok(depthOf('Analyse en détail mes comptes et compare les trois scénarios pour décider', [], true)) })
