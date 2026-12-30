import test from 'node:test'
import assert from 'node:assert/strict'
import { amounts, datesIn, guessProject, rateOf, readReceipt, receiptFromAi, sameMoney } from '../src/lib/recu.ts'
import { ideas, rivals, scTrack, scWords, trends } from '../src/lib/motcle.ts'
import { reviewsOf } from '../src/lib/gsc.ts'
import { askFor, casesOf, closeId, draftFor, pastOf } from '../src/lib/service.ts'
import { factsFor, RULES0 } from '../src/lib/regles.ts'
import { taxOf } from '../src/lib/export.ts'
import { COLLS } from '../src/types.ts'
const now = '2026-12-30', at = now + 'T09:00:00.000Z', own = { sirens: ['942067349'], names: ['DCR', 'BearPop'], known: ['Point P', 'OVH'], now }, D = (x: object = {}): any => ({ ...Object.fromEntries(COLLS.map(c => [c, []])), projects: [{ id: 'dcr', name: 'DCR', kind: 'btp' }, { id: 'ours', name: 'BearPop', kind: 'boutique' }, { id: 'rytu', name: 'RYTU', kind: 'app' }], ...x })

test('tickets et factures : montant, TVA, date, fournisseur', () => {
  const T: [string, string, any][] = [
    ['caisse', 'LEROY MERLIN\n12 RUE DU PORT\n62100 CALAIS\nLE 28/12/2026 14:12\nENDUIT 2 x 18,90 37,80\nBANDE 6,45\nTOTAL TTC 44,25\nTVA 20,00% 36,88 7,37\nCB 44,25', { who: 'Leroy Merlin', ttc: 4425, tax: 737, date: '2026-12-28', cat: 'Matériaux', paid: true, sure: true }],
    ['espèces et rendu', 'BOULANGERIE DU COIN\n30/12/26 08:12\nSANDWICH 5,50\nCAFE 1,50\nTOTAL 7,00\nESPECES 10,00\nRENDU 3,00\nDont TVA 10% 0,64', { ttc: 700, tax: 64, date: '2026-12-30', cat: 'Repas', paid: true }],
    ['deux taux', 'RESTAURANT LE PHARE\nTicket 1183\n12 decembre 2026\nTOTAL HT 41,00\nTVA 10,00 % 30,00 3,00\nTVA 20,00 % 11,00 2,20\nTOTAL TTC 46,20 €\nCarte bancaire 46,20', { ttc: 4620, tax: 520, date: '2026-12-12', sure: true }],
    ['facture à payer', 'POINT P\nFacture n° F2612-0088\nDate de facture : 05/12/2026\nDate d’échéance : 04/01/2027\nClient : DCR\nTotal HT 1 250,00 €\nTVA 20 % 250,00 €\nNet à payer TTC 1 500,00 €\nPaiement par virement, IBAN FR76', { who: 'Point P', ttc: 150000, tax: 25000, date: '2026-12-05', due: '2027-01-04', ref: 'F2612-0088', paid: false, sure: true }],
    ['franchise', 'Atelier Martin\nFacture n° 2026-14\nLe 2 novembre 2026\nTotal 350,00 €\nTVA non applicable, art. 293 B du CGI\nPayée par chèque', { ttc: 35000, tax: 0, free: true, date: '2026-11-02' }],
    ['codes sans signe %', 'STATION TOTAL ENERGIES\n15-12-2026\nGAZOLE 42,10 L\nTOTAL 72,83\n20,00 60,69 12,14 72,83\nCB 72,83', { ttc: 7283, tax: 1214, cat: 'Carburant' }],
    ['anglais', 'Netlify, Inc.\nInvoice number INV-20418\nDate 2026-12-01\nTotal 19,00\nAmount due 19,00\nPaid by visa', { ttc: 1900, cat: 'Hébergement', paid: true }],
  ]
  for (const [n, t, x] of T) { const r: any = readReceipt(t, own); for (const k in x) assert.equal(r[k], x[k], `${n} : ${k}`) }
  assert.deepEqual(amounts('Total 1 234,56 € le 12/12/2026'), [123456]); assert.deepEqual(amounts('12, 50 €'), [1250]); assert.deepEqual(datesIn('1er janvier 2027 et 31/02/2026'), ['2027-01-01'])
})
test('TVA de plusieurs taux : l’export redonne la taxe exacte', () => { for (const [ttc, tax] of [[4620, 520], [98765, 12345], [250000, 31111]]) assert.equal(taxOf({ amount: ttc, vat: rateOf({ ttc, tax, vat: [] })! }), tax); assert.equal(rateOf({ ttc: 1200, tax: 200, vat: [{ rate: 20, base: 1000, tax: 200 }] }), 20) })
test('projet probable et achat déjà noté', () => {
  const m = (id: string, x = {}): any => ({ id, label: id, kind: 'expense', amount: 7186, date: '2026-12-20', repeat: 'none', createdAt: at, ...x }), r = readReceipt('OVH\nFacture n° FR48211\nDate : 18/12/2026\nHébergement\nTotal TTC 71,86 €', own)
  assert.equal(guessProject(r, 'Hébergement pour BearPop', D()).id, 'ours'); assert.equal(guessProject(r, '', D({ money: [m('a', { who: 'OVH', projectId: 'rytu' })] })).id, 'rytu'); assert.equal(guessProject({ ...r, who: 'X', cat: 'Matériaux' }, '', D()).id, 'dcr'); assert.equal(guessProject({ ...r, who: 'X' }, '', D()).id, undefined)
  assert.equal(sameMoney(r, [m('b', { label: 'Prlv ovh sas', bank: ['k'] })])?.id, 'b'); assert.equal(sameMoney(r, [m('c', { label: 'Autre chose' })]), undefined); assert.equal(sameMoney(r, [m('d', { label: 'OVH', amount: 7185 })]), undefined)
})
test('IA : un montant absent du document est refusé', () => {
  const t = 'Boutique\nArticle 12,00\nSomme 24,00', b = readReceipt(t, own), ai = (x: object) => receiptFromAi(JSON.stringify(x), t, b, own)!; assert.notEqual(ai({ total_ttc: 99 }).ttc, 9900); assert.equal(ai({ total_ttc: 24, supplier: 'Boutique du port', date: '2026-12-01', category: 'Stock', vat: [{ rate: 20, base: 20, tax: 4 }] }).ttc, 2400); assert.equal(ai({ total_ttc: 24, vat: [{ rate: 20, base: 20, tax: 4 }] }).vat.length, b.vat.length); assert.equal(ai({ supplier: 'DCR', date: '2030-01-01' }).who, b.who); assert.equal(receiptFromAi('rien', t, b, own), null)
})
test('Google : ce qui bouge, pourquoi, et l’article à écrire', async () => {
  const g = (k: string, clicks: number, shown: number, pos: number) => ({ k, clicks, shown, rate: clicks / shown, pos }), t = trends([g('/a', 40, 1000, 4), g('/b', 5, 900, 9), g('/c', 21, 500, 5)], [g('/a', 20, 900, 6.5), g('/b', 25, 950, 4), g('/c', 20, 500, 5), g('/d', 8, 100, 5)], [{ ...g('mot', 5, 900, 9), page: '/b' }], [{ ...g('mot', 25, 900, 4), page: '/b' }])
  assert.deepEqual(t.up.map(x => x.k), ['/a']); assert.deepEqual(t.down.map(x => x.k), ['/b', '/d']); assert.match(t.down[0].why, /Recule de la place 4 à 9/); assert.equal(t.down[0].by, 'mot'); assert.match(t.down[1].why, /N’apparaît plus/)
  const pairs = [{ ...g('comment accorder une guitare', 2, 800, 13), page: 'https://rytu.fr/' }, { ...g('tablature guitare', 9, 600, 8), page: 'https://rytu.fr/tablatures-guitare' }], q = [pairs[0], g('accorder guitare', 1, 200, 15), pairs[1], g('rytu', 50, 80, 5)], i = ideas({ q, pairs }, ['RYTU']); assert.equal(i[0].kind, 'article'); assert.deepEqual(i[0].also, ['accorder guitare']); assert.equal(i[1].kind, 'ameliorer'); assert.ok(!i.some(x => x.k === 'rytu'))
  assert.equal(rivals([{ ...g('x', 1, 100, 8), page: '/1' }, { ...g('x', 1, 80, 9), page: '/2' }]).length, 1)
  const calls: any[] = [], get = async (_: string, __: string, b?: any) => { calls.push(b); return { rows: [{ keys: ['a.b', '2026-12-01'], clicks: 1, impressions: 2, ctr: .5, position: 3 }] } }; await scWords('sc-domain:x.fr', 't', get, Date.parse(at)); assert.deepEqual([calls[0].startDate, calls[0].endDate, calls[1].startDate, calls[1].endDate], ['2026-11-30', '2026-12-27', '2026-11-02', '2026-11-29']); const k = await scTrack('s', ['a.b'], 't', get); assert.equal(k.get('a.b')!.length, 1); assert.equal(calls.at(-1).dimensionFilterGroups[0].filters[0].expression, '^(a\\.b)$')
})
test('service client : une file, le plus grave en haut, sans les robots ni les fournisseurs', () => {
  const r = (uid: number, subject: string, x = {}): any => ({ uid, box: 'b', folder: 'INBOX', from: 'Claire Martin', mail: 'claire@client.fr', subject, at: '2026-12-29T08:00:00Z', seen: false, ...x }), d = D({ secrets: [{ id: 'b', type: 'mail', projectId: 'ours' }], contacts: [{ id: 'c', name: 'Usine', role: 'Fournisseur', email: 'u@usine.cn', createdAt: at }], sync: [{ id: 's', projectId: 'ours', at, sales: { live: true, disputes: [{ id: 'dp1', amount: 2990, currency: 'eur', reason: 'product_not_received', due: '2027-01-02T00:00:00Z' }] } }], items: [{ id: 'av', type: 'retour', state: 'ouvert', title: 'Déçu', stars: 1, client: 'Marc', from: 'Amazon', projectId: 'ours', createdAt: at }], money: [{ id: 'm', kind: 'income', amount: 2990, who: 'Claire Martin', label: 'Kit', date: '2026-12-10', repeat: 'none', createdAt: at }] })
  const rows = [r(1, 'Où est ma commande ?'), r(2, 'Soldes', { bulk: true, mail: 'news@x.fr' }), r(3, 'Votre commande', { mail: 'u@usine.cn' }), r(4, 'Merci', { answered: true })], c = casesOf(d, rows, now); assert.deepEqual(c.map(x => x.kind + x.state), ['litigeouvert', 'avisouvert', 'mailouvert', 'mailrepondu']); assert.equal(c[2].projectId, 'ours')
  const p = pastOf(c[2], d); assert.equal(p.paid, 2990); const shut = { ...d, items: [...d.items, { id: closeId(c[2].key), type: 'retour', from: 'mail', state: 'clos', title: 'x', createdAt: at }] }; assert.equal(casesOf(shut, rows, now).filter(x => x.state === 'ouvert').length, 2)
  for (const x of c) assert.ok(draftFor(x).length > 30); assert.match(askFor(c[0], p), /N'invente rien/); assert.doesNotMatch(askFor(c[1], p), /@/)
  assert.equal(factsFor({ ...RULES0.find(r => r.id === 'rg-plainte')! }, d, now).length, 1)
})
test('avis Google : note, texte d’origine, réponse', async () => { const l = await reviewsOf('accounts/1/locations/2', 't', async u => { assert.match(u, /v4\/accounts\/1\/locations\/2\/reviews/); return { reviews: [{ reviewId: 'r1', starRating: 'TWO', comment: '(Translated by Google) Bad\n\n(Original)\nPas bien', reviewer: { displayName: 'Léa' }, createTime: at }, { reviewId: 'r2', starRating: 'STAR_RATING_UNSPECIFIED' }] } }); assert.deepEqual(l.map(x => [x.stars, x.text, x.who]), [[2, 'Pas bien', 'Léa']]) })
