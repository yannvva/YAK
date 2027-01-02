import test from 'node:test'
import assert from 'node:assert/strict'
import { readSearch } from '../src/lib/cherche.ts'
import { askOf, bulkSenders, dueOf, mailContext, sortMail, threads, waitsFor } from '../src/lib/triage.ts'
import { decodePart, signature, textPart } from '../commun/mail.js'
import type { MailLine } from '../src/types.ts'
const now = '2027-01-02', R = (q: string) => readSearch(q, now).find, L = (x: Partial<MailLine>): MailLine => ({ uid: 1, from: 'Paul', mail: 'paul@usine.fr', subject: 'Bonjour', at: '2027-01-02T09:00:00.000Z', seen: false, ...x }), C = mailContext({ contacts: [], follows: [], secrets: [], mailboxes: [] }, Date.parse('2027-01-02T12:00:00Z'), new Map([['ami@x.fr', 4]]))
test('recherche mail : phrases simples et mots-clés', () => {
  assert.deepEqual(R('devis toiture'), { text: 'devis toiture' }); assert.deepEqual(R('devis de toiture'), { text: 'devis de toiture' }); assert.deepEqual(R('de Claire avec pièce jointe'), { files: true, from: 'Claire' }); assert.deepEqual(R('mails de Claire Martin non lus'), { unread: true, from: 'Claire Martin' })
  assert.deepEqual(R('de:paul sujet:"bon de commande"'), { subject: 'bon de commande', from: 'paul' }); assert.deepEqual(R('facture depuis 7 jours'), { since: '2026-12-26', text: 'facture' }); assert.deepEqual(R('facture en décembre'), { since: '2026-12-01', before: '2027-01-01', text: 'facture' }); assert.deepEqual(R('a:marie@x.fr'), { to: 'marie@x.fr' }); assert.deepEqual(R('facture de janvier 2026'), { since: '2026-01-01', before: '2026-02-01', text: 'facture' })
})
test('mail : la demande et le délai sont lus dans le texte', () => {
  assert.equal(askOf('Bonjour Paul,\n\nNous avons bien avancé. Pouvez-vous m’envoyer le plan signé ? Merci.'), 'Pouvez-vous m’envoyer le plan signé ?'); assert.equal(askOf('Merci de votre confiance.\nCordialement'), undefined); assert.equal(askOf('Bonjour, comment allez-vous ?'), undefined); assert.match(askOf('Merci de nous retourner le contrat signé.') ?? '', /contrat/)
  const at = '2027-01-02T09:00:00.000Z'; assert.equal(dueOf('Merci de régler avant le 15 janvier.', at), '2027-01-15'); assert.equal(dueOf('Répondez sous 48 h svp', at), '2027-01-04'); assert.equal(dueOf('J’ai commandé le 15 janvier.', at), undefined); assert.equal(dueOf('Livraison sous 5 jours ouvrés', at), undefined)
  const s = sortMail(L({ peek: 'Pouvez-vous me renvoyer le devis signé avant le 4 janvier ?' }), C); assert.equal(s.rank, 'top'); assert.equal(s.due, '2027-01-04'); assert.ok(s.ask); assert.equal(sortMail(L({}), C).rank, 'read')
  assert.equal(sortMail(L({ mail: 'news@shop.fr', bulk: true, subject: 'Soldes', peek: 'Pouvez-vous résister ? Avant le 4 janvier.' }), C).rank, 'low'); assert.ok(sortMail(L({ mail: 'ami@x.fr' }), C).score > sortMail(L({}), C).score); const f = sortMail(L({ auth: 'fail' }), C); assert.ok(f.risk && f.forged)
})
test('mail : conversations, ménage et messages sans réponse', () => {
  const X = (uid: number, subject: string, at: string, x: Partial<MailLine> = {}) => { const r = { ...L({ uid, subject, at, ...x }), box: 'b', folder: 'INBOX' }; return { r, s: sortMail(r, C) } }, l = threads([X(3, 'Re: Plan', '2027-01-02T09:00:00Z'), X(2, 'Autre', '2027-01-02T08:00:00Z'), X(1, 'Plan', '2027-01-01T09:00:00Z')]); assert.deepEqual(l.map(x => [x.r.uid, x.old.length]), [[3, 1], [2, 0]])
  const b = bulkSenders([X(1, 'Promo', '2027-01-01T00:00:00Z', { bulk: true, mail: 'N@s.fr', unsub: 'https://s.fr/u' }), X(2, 'Promo', '2027-01-02T00:00:00Z', { bulk: true, mail: 'n@s.fr' }), X(3, 'Salut', now)].map((x, i) => ({ key: '' + i, m: x.r, s: x.s }))); assert.equal(b.length, 1); assert.deepEqual([b[0].n, b[0].unsub, b[0].keys.length], [2, 'https://s.fr/u', 2])
  const W = (x: object) => ({ uid: 1, folder: 'Sent', id: '<1>', mail: 'a@b.fr', name: 'A', subject: 'x', at: '2026-12-28T09:00:00Z', peek: 'Pouvez-vous confirmer la date ?', ...x }), t = Date.parse('2027-01-02T12:00:00Z'); assert.equal(waitsFor([W({}), W({ peek: 'Voici le document.', id: '<2>' }), W({ at: '2027-01-02T09:00:00Z', id: '<3>' }), W({ mail: 'noreply@b.fr', id: '<4>' })], [], t).length, 1); assert.equal(waitsFor([W({})], [{ id: 'f', kind: 'suivi', msg: '<1>', state: 'fait', createdAt: '' }], t).length, 0)
})
test('mail : début du texte décodé, signature contrôlée', () => {
  assert.equal(decodePart(Buffer.from('Caf=C3=A9 =E2=82=AC=\r\n5 =C3'), { code: 'quoted-printable', set: 'utf-8' }), 'Café €5'); assert.equal(decodePart(Buffer.from('<style>x</style><p>A&nbsp;&amp;&#233;</p><img src="x'), { html: true, code: '' }), 'A &é'); assert.equal(textPart({ childNodes: [{ type: 'application/pdf', part: '1', disposition: 'attachment' }, { type: 'text/html', part: '2' }, { type: 'text/plain', part: '3' }] })!.key, '3')
  assert.equal(signature('Authentication-Results: mx; dmarc=pass\r\nAuthentication-Results: x; dmarc=fail'), undefined); assert.equal(signature('authentication-results: mx; spf=softfail; dkim=none'), undefined); assert.equal(signature('Authentication-Results: mx; dmarc=fail'), 'fail')
})
