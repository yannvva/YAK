import test from 'node:test'
import assert from 'node:assert/strict'
import { mailWish, refIn } from '../src/lib/mailask.ts'
const W = (q: string, open = false, draft = false) => mailWish(q, { open, draft })
test('mail : la demande de réponse est reconnue, avec la bonne personne', () => {
  assert.deepEqual(W('Réponds au mail de Claire Martin que le colis part demain'), { kind: 'repondre', who: 'claire martin' })
  assert.deepEqual(W('réponds à la mairie pour confirmer jeudi'), { kind: 'repondre', who: 'mairie' })
  assert.deepEqual(W('Réponds à tous mes mails'), { kind: 'repondre', all: true }); assert.deepEqual(W('Rédige la réponse', true), { kind: 'repondre' })
  assert.deepEqual(W('dis lui que je suis d’accord', true), { kind: 'repondre' }); assert.deepEqual(W('réponds à ce mail', true), { kind: 'repondre' }); assert.deepEqual(W('réponds au dernier mail'), { kind: 'repondre' })
})
test('mail : retouches seulement avec un brouillon, et le reste va à l’agent', () => {
  assert.deepEqual(W('Plus court', true, true), { kind: 'retoucher' }); assert.equal(W('Plus court', true), null); assert.equal(W('Ajoute une tâche pour demain', true, true), null); assert.equal(W('Résume ce mail', true, true), null); assert.equal(W('Combien j’ai gagné ce mois-ci ?', true), null); assert.equal(W('Écris une note sur le chantier', true), null); assert.equal(W('dis-lui bonjour'), null)
  assert.equal(refIn('reponse=m12'), 'm12'); assert.equal(refIn('Réponse = m3; ton=ferme'), 'm3'); assert.equal(refIn('heure=10:00'), undefined)
})
