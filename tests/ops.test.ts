import test from 'node:test'
import assert from 'node:assert/strict'
import { askedOp, opOf, orderOf } from '../src/lib/ops.ts'
import { companyHint } from '../src/lib/hint.ts'
import { findTargets, planUpdate } from '../src/lib/change.ts'
import { COLLS } from '../src/types.ts'
const ps: any[] = [{ id: 'r', name: 'RYTU' }, { id: 'b', name: 'BearPop' }]
test('ordres simples : faits sans IA, et rien d’autre', () => {
  assert.deepEqual(orderOf('Mets tout à jour', ps), { op: 'tout', ids: undefined }); assert.deepEqual(orderOf('mets à jour RYTU', ps), { op: 'tout', ids: ['r'] }); assert.deepEqual(orderOf('Teste le site de BearPop', ps), { op: 'site', ids: ['b'] }); assert.deepEqual(orderOf('actualise les ventes', ps, 'r'), { op: 'ventes', ids: ['r'] }); assert.deepEqual(orderOf('relève les abonnés', ps), { op: 'abonnes', ids: undefined })
  for (const q of ['mets à jour le téléphone de Claire', 'mets un rdv demain à 15h', 'mets à jour la tâche relance', 'combien de ventes ce mois-ci ?', 'rédige un article sur la mise à jour du site']) assert.equal(orderOf(q, ps), null, q)
})
test('ordres de l’IA : seulement les opérations connues', () => {
  assert.deepEqual(askedOp('faire : tester le site, RYTU'), { op: 'site', name: 'RYTU' }); assert.deepEqual(askedOp('faire : tout mettre à jour'), { op: 'tout', name: '' }); assert.equal(askedOp('faire : supprimer les factures'), null); assert.equal(askedOp('factures en retard'), null); assert.equal(opOf('lire GitHub'), 'code'); assert.equal(opOf('mets à jour toutes les ventes Stripe'), 'ventes'); assert.equal(opOf('mets à jour tous les abonnés'), 'abonnes'); assert.equal(opOf('mets tout à jour, ventes et abonnés'), 'tout')
})
test('société proposée depuis les mentions du site', () => {
  const p: any = { id: 'r', name: 'RYTU', seen: { facts: [{ k: 'Éditeur', v: 'YV Digital Atelier' }, { k: 'SIREN', v: '942 067 349' }] } }; assert.deepEqual(companyHint(p, { companies: [] }), { name: 'YV Digital Atelier', siren: '942067349' })
  const co: any = { id: 'c', name: 'YV', siren: '942067349' }; assert.equal(companyHint(p, { companies: [co] })!.co, co); assert.equal(companyHint({ ...p, companyId: 'c' }, { companies: [co] }), null); assert.equal(companyHint({ ...p, seen: undefined }, { companies: [] }), null)
})
test('modifier partout : mouvement payé, document, compte social, raccourci', () => {
  const d: any = { ...Object.fromEntries(COLLS.map(c => [c, []])), projects: [{ id: 'r', name: 'RYTU', links: [] }], money: [{ id: 'm', label: 'Hébergement Netlify', kind: 'expense', amount: 1900, date: '2026-12-01' }], docs: [{ id: 'd', title: 'Assurance RC', category: 'Juridique' }], items: [{ id: 'i', type: 'reseau', title: 'Instagram @rytu', state: 'actif', fans: 100, net: 'instagram' }] }
  const up = (title: string, set: string) => { const t = findTargets(d, title); assert.equal(t.length, 1, title); return planUpdate({ title, set, date: '', project: '' }, d, '2026-12-30', t[0]).part as any }
  assert.equal(up('Hébergement Netlify', 'montant=24,50').amount, 2450); assert.equal(up('Assurance RC', 'dossier=Assurance; valable jusqu’au=2027-03-01').category, 'Assurance'); const f = up('Instagram @rytu', 'abonnés=1 250'); assert.equal(f.fans, 1250); assert.equal(f.log.length, 1); assert.deepEqual(up('RYTU', 'lien=Offres | https://rytu.fr/offres').links, [{ label: 'Offres', url: 'https://rytu.fr/offres' }])
})
