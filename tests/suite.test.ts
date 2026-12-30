import test from 'node:test'
import assert from 'node:assert/strict'
import { fixRoute, nextOf } from '../src/lib/suite.ts'
import { blocks, makeDocx } from '../src/lib/makefile.ts'
import { COLLS, type Data } from '../src/types.ts'
const now = '2026-12-30', D = (x: object = {}) => ({ ...Object.fromEntries(COLLS.map(c => [c, []])), projects: [{ id: 'p1', name: 'RYTU', status: 'actif', createdAt: now }, { id: 'p2', name: 'Plele', status: 'actif', createdAt: now }], ...x }) as unknown as Data
const T = (id: string, projectId: string, due: string) => ({ id, title: 'T' + id, projectId, due, done: false, createdAt: now }), F = { id: 'f1', kind: 'income', label: 'Facture 12', amount: 1000, date: '2026-10-01', due: '2026-11-01', open: true, projectId: 'p1', createdAt: now }
test('et ensuite : seulement ce qui attend, jamais la page ouverte', () => {
  assert.deepEqual(nextOf(D(), now, 'argent').filter(x => x.to === 'taches'), []); const d = D({ tasks: [T('1', 'p1', '2026-12-20'), T('2', 'p2', '2026-12-30')], money: [F] })
  const a = nextOf(d, now, 'contacts', { todo: 2 }); assert.ok(a.length <= 3); assert.equal(a.find(x => x.to === 'taches')?.n, 2); assert.ok(a.some(x => x.to === 'argent/factures' && x.bad)); assert.ok(!nextOf(d, now, 'taches').some(x => x.to === 'taches')); assert.ok(!nextOf(d, now, 'argent').some(x => x.to.startsWith('argent'))); assert.ok(!nextOf(d, now, 'valider', { todo: 2 }).some(x => x.to === 'valider')); assert.deepEqual(nextOf(d, now, 'dashboard'), []); assert.equal(nextOf(d, now, 'taches', { todo: 1 })[0].to, 'valider')
})
test('et ensuite : dans un dossier, on reste dans ce dossier', () => {
  const d = D({ tasks: [T('1', 'p1', '2026-12-20'), T('2', 'p2', '2026-12-20')], money: [F] }), l = nextOf(d, now, 'projet/p1/notes', { todo: 4, mails: 3 }); assert.ok(l.length > 1 && l.every(x => x.to.startsWith('projet/p1/'))); assert.equal(l.find(x => x.to === 'projet/p1/taches')?.n, 1); assert.ok(!nextOf(d, now, 'projet/p1/taches').some(x => x.to.endsWith('/taches')))
})
test('adresses : la bonne page, sans toucher aux vraies', () => { assert.equal(fixRoute('projets'), 'accueil'); assert.equal(fixRoute('factures'), 'argent/factures'); for (const r of ['dashboard', 'argent/ticket', 'emails', 'constructor', 'google/mots']) assert.equal(fixRoute(r), r) })
test('texte mis en forme : même lecture dans la page et dans Word', () => { assert.equal(blocks('# Titre\n\n- a\n- b')[1].k, 'ul'); assert.ok(makeDocx('x', '# Titre').length > 500) })
