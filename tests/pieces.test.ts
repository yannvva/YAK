import test from 'node:test'
import assert from 'node:assert/strict'
import { creditOf, fromQuote, moneyOf, nextNumber, pieceGaps, pieceTotals } from '../src/lib/piece.ts'
import { toIcs } from '../src/lib/ics.ts'
import { events } from '../src/lib/logic.ts'
import { nextBill } from '../src/lib/invoice.ts'
import { taxOf } from '../src/lib/export.ts'
import { readBackup } from '../src/lib/backup.ts'
import { COLLS, type Data } from '../src/types.ts'

const now = '2026-12-28', d = (x: Partial<Data> = {}) => ({ ...Object.fromEntries(COLLS.map(c => [c, []])), projects: [{ id: 'dcr', companyId: 'c1' }, { id: 'bp', companyId: 'c2' }], ...x }) as unknown as Data
const Q = { id: 'q', type: 'piece', pk: 'devis', ref: 'D-2026-001', state: 'accepte', title: 'Cantine', projectId: 'dcr', client: 'Commune', address: 'Paris', start: now, createdAt: now, lines: [{ t: 'Peinture', q: 320.5, u: 'm²', p: 2199, v: 20 }, { t: 'Sol', q: 3, u: 'u', p: 3333, v: 10 }, { t: 'Dépose', q: 1, u: '', p: 1001, v: 20 }] } as any

test('devis : totaux par taux, au centime', () => {
  const t = pieceTotals(Q); assert.deepEqual(t.rates, [{ v: 20, ht: 704780 + 1001, tax: 141156 }, { v: 10, ht: 9999, tax: 1000 }]); assert.equal(t.ttc, t.ht + t.tax); assert.equal(pieceTotals({ ...Q, regime: 'franchise' }).tax, 0); assert.equal(pieceTotals({ lines: [] }).ttc, 0)
})
test('numéros : sans trou, par société, par type, par année', () => {
  const x = d({ items: [{ ...Q, pk: 'facture', ref: 'F-2026-003' }, { ...Q, id: 'b', pk: 'facture', projectId: 'bp', ref: 'F-2026-090' }, { ...Q, id: 'n', pk: 'facture', ref: undefined }] as any, money: [{ ref: 'F-2026-007', projectId: 'dcr' }] as any })
  assert.equal(nextNumber(x, 'facture', '2026', 'dcr'), 'F-2026-008'); assert.equal(nextNumber(x, 'facture', '2026', 'bp'), 'F-2026-091'); assert.equal(nextNumber(x, 'facture', '2027', 'dcr'), 'F-2027-001'); assert.equal(nextNumber(x, 'devis', '2026', 'dcr'), 'D-2026-001')
})
test('acompte, facture finale et avoir : le compte est juste', () => {
  const dep = { ...fromQuote(Q, d({ items: [Q] }), 'f1', now, 30), state: 'envoye', ref: 'F-2026-001' }, fin = fromQuote(Q, d({ items: [Q, dep] }), 'f2', now), T = pieceTotals
  assert.ok(Math.abs(T(dep).ht - T(Q).ht * .3) <= 1); assert.equal(T(dep).ht + T(fin).ht, T(Q).ht); assert.ok(Math.abs(T(dep).ttc + T(fin).ttc - T(Q).ttc) <= 2); assert.match(fin.lines!.at(-1)!.t, /F-2026-001/)
  assert.equal(T(creditOf(dep, 'a', now)).ttc, -T(dep).ttc)
  const m = moneyOf({ ...dep, site: 's' }, now); assert.deepEqual([m.kind, m.open, m.amount, m.ref, m.site], ['income', true, T(dep).ttc, 'F-2026-001', 's']); assert.ok(Math.abs(taxOf(m) - T(dep).tax) <= 1); assert.equal(moneyOf(creditOf(dep, 'a', now), now).kind, 'expense')
  assert.equal(nextBill([{ ...m, label: 'Facture F-1, Situation n° 4, École' }], 's'), 5)
})
test('avant l’envoi : ce qui manque est dit', () => { assert.deepEqual(pieceGaps(Q, { id: 'c', name: 'DCR', createdAt: now }), []); const g = pieceGaps({ ...Q, pk: 'facture', address: '', client: '' }, undefined); assert.ok(g.includes('le nom du client') && g.includes('l’adresse du client') && g.some(x => x.startsWith('ta société'))) })
test('rendez-vous et entretien : calendrier et agenda', () => {
  const x = d({ items: [{ id: 'r', type: 'rdv', state: 'prevu', title: 'Réunion ; été, école', start: '2026-12-30', at: '23:30', dur: 90, place: 'Salle 2', projectId: 'dcr', createdAt: now }, { id: 'o', type: 'rdv', state: 'prevu', title: 'Passé', start: '2026-12-01', createdAt: now }, { id: 'm', type: 'materiel', state: 'service', title: 'Camion', backup: '2025-12-20', every: 365, createdAt: now }] as any }), e = events(x, now, '2027-01-31')
  assert.deepEqual(e.map(y => [y.kind, y.date]), [['materiel', '2026-12-20'], ['rdv', '2026-12-30']]); const s = toIcs(e, () => 'DCR', '2026-12-28T10:00:00.000Z')
  assert.match(s, /DTSTART;TZID=Europe\/Paris:20261230T233000\r\nDTEND;TZID=Europe\/Paris:20261231T010000/); assert.match(s, /SUMMARY:Réunion \\; été\\, école/); assert.ok(s.split('\r\n').every(l => new TextEncoder().encode(l).length <= 75)); assert.match(s, /DTSTART;VALUE=DATE:20261220\r\nDTEND;VALUE=DATE:20261221/)
})
test('sauvegarde : pièces et rendez-vous relus', () => { const f = (i: object) => readBackup(JSON.stringify({ app: 'yak', data: { items: [i] } })); assert.ok(f({ ...Q, amount: 5 })); assert.ok(f({ ...creditOf(Q, 'a', now), amount: -5 })); assert.deepEqual(f({ ...Q, lines: [{ t: 1 }] })!.lost!.map(x => x.split(' : ').at(-1)), ['lines']); assert.ok(f({ id: 'r', type: 'rdv', state: 'prevu', title: 'x', at: '10:30', dur: 60, start: now, createdAt: now })) })
