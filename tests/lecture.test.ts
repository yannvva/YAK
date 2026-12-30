import test from 'node:test'
import assert from 'node:assert/strict'
import { changesOf, findCompany, sirenIn } from '../src/lib/company.ts'
import { draftTotal, readDevis, readLine } from '../src/lib/devis.ts'
import { toLines } from '../src/lib/ocr.ts'

test('sociétés : le SIREN sort d’un lien Pappers, societe.com ou de l’État', async () => {
  const S = '942067349'; for (const u of [`https://www.pappers.fr/entreprise/yv-digital-atelier-${S}`, `https://www.societe.com/societe/yv-digital-atelier-${S}.html`, `https://annuaire-entreprises.data.gouv.fr/entreprise/yv-${S}?x=1`, `https://www.societe.com/etablissement/yv-94206734900012.html`, '942 067 349', 'FR68 942 067 349', 'SIRET 942 067 349 00012']) assert.equal(sirenIn(u), S, u)
  assert.equal(sirenIn('https://www.pappers.fr/recherche?q=dupont'), undefined); assert.equal(sirenIn('Dupont 123456789'), undefined)
  await assert.rejects(findCompany('https://www.pappers.fr/', (async () => { throw new Error('non appelé') }) as unknown as typeof fetch), /./)
  let asked = ''; const r = await findCompany(`https://www.pappers.fr/entreprise/x-${S}`, (async (u: string) => { asked = u; return Response.json({ results: [{ siren: S, nom_raison_sociale: 'YV', nature_juridique: '1000', siege: { siret: '94206734900012', adresse: '1 RUE X 75001 PARIS' }, etat_administratif: 'A' }] }) }) as typeof fetch); assert.match(asked, /q=942067349/); assert.equal(r[0].tva, 'FR68942067349')
  assert.deepEqual(changesOf({ id: 'a', name: 'yv', address: 'ailleurs', createdAt: '' } as any, r[0]).map(x => x.k), ['legal', 'siren', 'siret', 'tva', 'address'])
})
test('devis : lignes lues, y compris les milliers séparés par une espace', () => {
  const L = (s: string) => { const l = readLine(s, 20); return l && [l.t, l.q, l.u, l.p, l.v, !!l.doubt] }
  assert.deepEqual(L('Pose de carrelage\t12,5\tm²\t45,00 €\t562,50 €'), ['Pose de carrelage', 12.5, 'm²', 4500, 20, false]); assert.deepEqual(L('1.2 Dépose cloison 2 1 250,00 2 500,00'), ['Dépose cloison', 2, 'u', 125000, 20, false]); assert.deepEqual(L('Peinture deux couches 320 m2 22,00 7 040,00 10 %'), ['Peinture deux couches', 320, 'm²', 2200, 10, false])
  assert.deepEqual(L('Installation de chantier\tforfait\t1 800,00 €'), ['Installation de chantier', 1, 'forfait', 180000, 20, false]); assert.deepEqual(L('Ragréage 40 m² 18,00 900,00'), ['Ragréage', 40, 'm²', 1800, 20, true]); assert.equal(L('Total HT 12 500,00 €'), null); assert.equal(L('Validité du devis 30 jours'), null); assert.equal(L('75001 Paris'), null)
})
test('devis : document entier, client distinct de toi, total contrôlé', () => {
  const d = readDevis(`DCR Construction\nSIRET 942 067 349 00012\nDevis n° D-2026-014\tDate : 12/12/2026\nClient : Commune de Test\n1 place de la Mairie\n91000 Évry\nSIREN 732 829 320\nObjet : Réfection de la cantine\nDésignation\tQté\tUnité\tP.U. HT\tTotal HT\nDépose des anciens revêtements\t120\tm²\t15,00\t1 800,00\nFourniture et pose d’un sol souple\nen lés soudés\t120\tm²\t79,50\t9 540,00\nTotal HT\t11 340,00 €\nTVA 10 %\t1 134,00\nTotal TTC\t12 474,00`, { sirens: ['942067349'], names: ['DCR Construction'] })
  assert.deepEqual([d.client, d.address, d.siren, d.title, d.date, d.ref, d.total, draftTotal(d)], ['Commune de Test', '1 place de la Mairie, 91000 Évry', '732829320', 'Réfection de la cantine', '2026-12-12', 'D-2026-014', 1134000, 1134000]); assert.deepEqual(d.lines.map(l => [l.t, l.v]), [['Dépose des anciens revêtements', 10], ['Fourniture et pose d’un sol souple en lés soudés', 10]])
})
test('lecture : les colonnes d’une page sont gardées', () => { const w = (s: string, x: number, y: number) => ({ s, x, y, w: s.length * 6, h: 10 }); assert.equal(toLines([w('45,00', 200, 20), w('Pose', 0, 21), w('sol', 28, 20), w('Titre', 0, 0)]), 'Titre\nPose sol\t45,00') })
