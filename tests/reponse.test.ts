import test from 'node:test'
import assert from 'node:assert/strict'
import { checkReply, elsewhere, noNeed, toAnswer, trap } from '../src/lib/reponse.ts'
const MAIL = 'Bonjour, ma commande BP-20418 de 1 250,00 € n’est pas arrivée. Je l’attendais le 5 janvier. Claire, claire@client.example'
test('réponse : ce qui est dans le mail passe sans remarque', () => { assert.deepEqual(checkReply('Bonjour Claire,\n\nVotre commande BP-20418 (1250 €) part demain. Vous la recevrez avant le 5 janvier.\n\nCordialement,', MAIL), { stop: [], look: [] }) })
test('réponse : passages oubliés bloqués, inventions signalées', () => {
  for (const x of ['le [date]', '[à compléter]', '{{prenom}}', 'n° XXXX']) assert.equal(checkReply(`Bonjour, ${x}`, MAIL).stop.length, 1, x)
  const l = (t: string, o = {}) => checkReply(t, MAIL, o).look.join(' '); assert.match(l('Je vous dois 80 €.'), /Montant.*80,00/); assert.equal(l('Le total est de 80 €.', { sums: [8000] }), ''); assert.match(l('Livraison le 12 janvier.'), /Date.*12 janvier/); assert.equal(l('Livraison le 5/01.'), ''); assert.match(l('Suivi 6A12345678901.'), /Numéro/); assert.match(l('Voir https://autre.fr/x.'), /lien/)
  assert.match(l('Nous vous remboursons demain.'), /remboursement/); assert.match(l('Vous serez remboursé.'), /remboursement/); assert.match(l('Vous trouverez le plan ci-joint.'), /pièce jointe/); assert.match(l('Merci de votre message, je te rappelle, à toi.'), /tu/); assert.match(l('IBAN : FR76 3000 6000 0112 3456 7890 189'), /RIB/)
})
test('mail reçu : demandes d’escroquerie repérées, messages normaux laissés', () => {
  for (const t of ['Voici notre nouveau RIB pour vos règlements', 'Nos coordonnées bancaires ont changé', 'Merci de nous communiquer le code reçu par SMS', 'Achète des cartes cadeaux']) assert.ok(trap(t), t)
  for (const t of [MAIL, 'Vous trouverez notre RIB sur la facture', 'J’ai oublié mon mot de passe, que faire ?', 'Il y a eu un changement de date pour la réunion']) assert.equal(trap(t), null, t)
  assert.ok(elsewhere('a@mairie.fr', 'b@pirate.com')); assert.ok(!elsewhere('a@mail.boutique.fr', 'sav@boutique.fr')); assert.ok(!elsewhere(undefined, 'a@b.fr'))
})
test('à préparer : le dernier de chaque échange, jamais un robot ni un mail déjà répondu', () => {
  const now = Date.parse('2026-12-30T12:00:00Z'), m = (uid: number, mail: string, subject: string, at: string, x = {}) => ({ r: { uid, from: 'x', mail, subject, at, seen: false, ...x }, top: true })
  const l = [m(1, 'a@b.fr', 'Commande', '2026-12-28T10:00:00Z'), m(2, 'a@b.fr', 'Re: Commande', '2026-12-29T10:00:00Z'), m(3, 'no-reply@b.fr', 'Facture', '2026-12-29T10:00:00Z'), m(4, 'c@d.fr', 'Q', '2026-12-29T09:00:00Z', { answered: true }), m(5, 'e@f.fr', 'Vieux', '2026-11-01T09:00:00Z'), { ...m(6, 'g@h.fr', 'R', '2026-12-29T09:00:00Z'), risk: true }, m(7, 'i@j.fr', 'S', '2026-12-29T09:00:00Z'), { ...m(8, 'k@l.fr', 'T', '2026-12-29T09:00:00Z'), top: false }]
  assert.deepEqual(toAnswer(l as never, (r: any) => String(r.uid), k => k === '7', now).map((r: any) => r.uid), [2]); assert.ok(noNeed('Pas de réponse utile : simple remerciement.')); assert.ok(!noNeed('Il demande un devis.'))
})
