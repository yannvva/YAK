import test from 'node:test'
import assert from 'node:assert/strict'
import { unescape } from '../commun/entites.js'
import { decodePart } from '../commun/mail.js'
import { dayGroup, mailTime, readable, type Piece } from '../src/lib/mailtext.ts'
import { sortMail, type Ctx } from '../src/lib/triage.ts'
import { trap } from '../src/lib/reponse.ts'
const T = (l: Piece[][]) => l.map(x => x.map(p => typeof p === 'string' ? p : `<${p.t}>`).join('')).join('\n'), C: Ctx = { known: new Map(), firms: new Map(), rules: new Map(), own: new Set(), now: Date.now() }, M = (x: object) => ({ uid: 1, from: 'X', mail: 'bonjour@x.example', subject: '', at: new Date().toISOString(), seen: false, ...x })
test('mail : codes HTML décodés, même deux fois', () => { assert.equal(unescape('ann&eacute;e d&#039;achat &amp;eacute;quipes &euro; &amp; &Agrave; &inconnu; &#x27;'), "année d'achat équipes € & À &inconnu; '"); assert.equal(decodePart(Buffer.from('Cette ann&eacute;e, remerciez vos &eacute;quipes avec du pouvoir d&#039;achat https://suivi.x/abc?d=1'), { html: false, code: '', key: '1' }), "Cette année, remerciez vos équipes avec du pouvoir d'achat"); assert.equal(decodePart(Buffer.from('<p>Voir ce message dans votre navigateur</p><p>Bonjour l&eacute;a</p>'), { html: true, code: '', key: '1' }), 'Bonjour léa') })
test('mail : liens nommés, pied et historique repliés', () => {
  const U = 'https://www.reseau.example/email/click/?user_id=' + 'A1b2'.repeat(40), r = readable(`[Se désinscrire](${U})\nVoir la mise en page\nPour afficher ce contenu, ouvrez l’URL suivante dans votre navigateur.: ${U}\n\nDes idées pour toi\n\n- Salon bleu: ${U}\n\nVisite ${U} ou https://court.fr/a.\n\nRéseau\n\n651 rue Exemple, 75000 Paris\n\n    Centre d’aide: ${U}\n\n    Politique de confidentialité: ${U}\n\n    Se désabonner: ${U}`)
  assert.match(T(r.body), /Des idées pour toi/); assert.match(T(r.body), /• <Salon bleu>/); assert.match(T(r.body), /Visite <reseau.example> ou <court.fr\/a>\./); assert.ok(!/user_id|Centre d|navigateur|mise en page/.test(T(r.body))); assert.match(T(r.foot), /<Centre d’aide>[\s\S]*<Politique de confidentialité>[\s\S]*<Se désabonner>/); assert.ok(r.foot.flat().some(p => typeof p === 'object' && p.u === U))
  const q = readable('Bonjour,\n\nD’accord pour jeudi.\n\nCentre d’aide à voir ensemble ?\n\nLe 2 janvier 2027 à 10:00, Paul a écrit :\n> Jeudi ?'); assert.match(T(q.body), /D’accord pour jeudi/); assert.match(q.quote, /Jeudi \?/); assert.equal(T(readable('Un seul mot').body), 'Un seul mot')
  assert.equal(T(readable(`Voir la facture\n[${U}]`).body), '<Voir la facture>')
})
test('tri : une publicité de cartes cadeaux n’est ni à traiter ni une arnaque', () => {
  const ad = M({ from: 'Cette année', subject: 'Demandez vos cartes', peek: "Cette année, remerciez vos équipes avec du pouvoir d'achat. Cartes cadeaux dès 20 €" }), s = sortMail(ad as never, C); assert.equal(s.rank, 'low'); assert.ok(s.mass); assert.equal(trap(ad.peek as string, s.mass), null)
  assert.ok(trap('Peux-tu acheter 3 cartes cadeaux et m’envoyer les codes ?')); assert.ok(trap('Voici notre nouveau RIB', true))
  const p = sortMail(M({ from: 'Claire', mail: 'claire@client.example', subject: 'Ma commande', peek: 'Bonjour, pouvez-vous me dire où en est ma commande ? Merci' }) as never, C); assert.equal(p.rank, 'top'); assert.ok(!p.mass); assert.ok(!sortMail(M({ subject: 'Re: Demandez vos badges', peek: 'Commandez les badges avant lundi, remerciez les équipes.' }) as never, C).mass)
})
test('mail : dates comme dans une messagerie', () => { const n = new Date('2027-01-02T16:00:00'); assert.equal(mailTime('2027-01-02T08:05:00', n), '08:05'); assert.equal(mailTime('2027-01-01T23:00:00', n), 'hier'); assert.equal(mailTime('2026-12-15T10:00:00', n), '15 déc.'); assert.match(mailTime('2025-12-15T10:00:00', n), /2025/); assert.equal(dayGroup('2026-12-29T10:00:00', n), '7 derniers jours') })
