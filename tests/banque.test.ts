import test from 'node:test'
import assert from 'node:assert/strict'
import { bankOps, cents, cleanLabel, lastBank, readOfx, readQif, readRows, reconcile } from '../src/lib/bank.ts'
import { treso, SOLDE } from '../src/lib/treso.ts'
import { runAgent } from '../src/lib/agents.ts'
import { wise } from '../src/lib/wise.ts'
import { readFile } from '../src/lib/office.ts'
import { COLLS } from '../src/types.ts'
const D = (x: object): any => ({ ...Object.fromEntries(COLLS.map(c => [c, []])), projects: [{ id: 'dcr', name: 'DCR' }], ...x }), M = (id: string, x: object): any => ({ id, label: id, kind: 'expense', amount: 1000, date: '2026-12-01', repeat: 'none', createdAt: '2026-12-01', ...x })
const T = (d: string, a: string, n: string, id = d + a) => `<STMTTRN><TRNTYPE>X<DTPOSTED>${d}120000<TRNAMT>${a}<FITID>${id}<NAME>${n}</STMTTRN>`, OFX = (...l: string[]) => `OFXHEADER:100\n<OFX><BANKTRANLIST>${l.join('\n')}</BANKTRANLIST><LEDGERBAL><BALAMT>1520.35<DTASOF>20261230</LEDGERBAL></OFX>`
const state = (s: any, d: any) => reconcile(s, d).map(m => m.state), S = (...l: string[]) => readOfx(OFX(...l))
let k = 0; const apply = (d: any, l: any) => { const m = new Map(d.money.map((x: any) => [x.id, x])); for (const o of bankOps(l, () => 'n' + ++k, 'x')) 'item' in o ? m.set(o.item.id, o.item) : m.set(o.id, { ...(m.get(o.id) as object), ...o.part }); return { ...d, money: [...m.values()] } }
test('montants : toutes les écritures des banques', () => { for (const [t, n] of [['1 234,56', 123456], ['-1.234,56', -123456], ['1,234.56', 123456], ['(12,00)', -1200], ['12,00-', -1200], ['1.234', 123400], ['12.5', 1250], ['0.123', 12], ['+45', 4500], ['1 250,00 €', 125000], ["1'234.50", 123450]] as const) assert.equal(cents(t), n, t); assert.equal(cents('abc'), undefined); assert.equal(cents(''), undefined) })
test('OFX, QIF, CSV à deux colonnes et CSV à une colonne', () => {
  const s = S(T('20261205', '-29.99', 'PRLV SEPA OVH SAS'), T('20261206', '18400.00', 'VIR COMMUNE EXEMPLE F-2026-031')); assert.deepEqual(s.lines.map(l => [l.date, l.amount, l.label]), [['2026-12-05', -2999, 'Ovh sas'], ['2026-12-06', 1840000, 'Commune exemple F-2026-031']].map((x, i) => i ? [x[0], x[1], s.lines[1].label] : x)); assert.equal(s.balance!.amount, 152035)
  assert.equal(readQif('!Type:Bank\nD05/12/2026\nT-12,50\nPBOULANGERIE\n^\nD06/12/2026\nT1 000,00\nPVIR X\n^\n').lines[1].amount, 100000)
  const a = readRows([['Compte 123', ''], ['Date', 'Date valeur', 'Libellé', 'Débit euros', 'Crédit euros'], ['05/12/2026', '05/12/2026', 'CB AMAZON', '45,00', ''], ['06/12/2026', '', 'VIR CLIENT', '', '1 200,00'], ['', '', 'Solde au 06/12', '', '99,00']])!; assert.deepEqual(a.lines.map(l => l.amount), [-4500, 120000]); assert.equal(a.odd.length, 0)
  assert.deepEqual(readRows([['Date opération', 'Libellé simplifié', 'Montant'], ['2026-12-05', 'X', '-3,20']])!.lines.map(l => l.amount), [-320]); assert.equal(readRows([['Nom', 'Prix'], ['a', '1']]), null)
})
test('libellé : ni numéro de carte ni IBAN gardé', () => { const t = cleanLabel('VIR SEPA RECU DE DUPONT FR76 3000 6000 0112 3456 7890 189 REF 99887766554433'); assert.ok(/dupont/i.test(t)); assert.ok(!/\d{4}/.test(t), t) })
test('factures : numéro, nom, montant seul, paiement partiel', () => {
  const d = D({ money: [M('f31', { kind: 'income', open: true, amount: 1840000, label: 'Situation 3', who: 'Commune exemple', ref: 'F-2026-031', projectId: 'dcr' }), M('f32', { kind: 'income', open: true, amount: 50000, label: 'Travaux', who: 'Dupont', ref: 'F-2026-032' }), M('f33', { kind: 'income', open: true, amount: 77700, label: 'Etude', who: 'Martin' })] })
  const s = S(T('20261206', '18400.00', 'VIR COMMUNE EXEMPLE'), T('20261207', '200.00', 'VIR INST F2026032'), T('20261208', '777.00', 'VIR INCONNU')), r = reconcile(s, d); assert.deepEqual(r.map(m => [m.state, !!m.doubt]), [['facture', false], ['acompte', false], ['facture', true]])
  const d2 = apply(d, r.filter(m => !m.doubt)), f = d2.money.find((m: any) => m.id === 'f31'); assert.equal(f.open, undefined); assert.equal(f.date, '2026-12-06'); assert.equal(f.issued, '2026-12-01'); assert.equal(d2.money.find((m: any) => m.id === 'f32').amount, 30000); assert.equal(d2.money.find((m: any) => /partie/.test(m.label)).amount, 20000)
  assert.deepEqual(state(s, d2).slice(0, 2), ['vu', 'vu']); assert.equal(lastBank(d2.money), '2026-12-07')
})
test('relire un relevé n’ajoute rien, deux achats identiques restent deux', () => {
  const s = S(T('20261205', '-4.50', 'CB BOULANGERIE', 'a'), T('20261205', '-4.50', 'CB BOULANGERIE', 'b')), d = apply(D({}), reconcile(s, D({}))); assert.equal(d.money.length, 2); assert.deepEqual(state(s, d), ['vu', 'vu']); assert.equal(apply(d, reconcile(s, d)).money.length, 2)
  // Le même achat, relu dans un autre format
  const c = readRows([['Date', 'Libellé', 'Montant'], ['05/12/2026', 'CB BOULANGERIE', '-4,50']])!; assert.deepEqual(state(c, d), ['vu'])
})
test('abonnement prévu, prix changé, Stripe, virement interne, rangement appris', () => {
  const d = D({ money: [M('ovh', { label: 'OVH hébergement', amount: 2999, repeat: 'monthly', date: '2026-10-05' }), M('fig', { label: 'Figma', amount: 1500, repeat: 'monthly', date: '2026-10-08' }), M('stripe-dcr-2026-12', { kind: 'income', label: 'Ventes Stripe', amount: 90000 }), M('pp', { label: 'Point P sable', cat: 'Matériaux', projectId: 'dcr', date: '2026-09-01' })] })
  const r = reconcile(S(T('20261206', '-29.99', 'PRLV OVH'), T('20261209', '-18.00', 'CB FIGMA'), T('20261210', '850.00', 'STRIPE PAYMENTS'), T('20261211', '-500.00', 'VIREMENT INTERNE LIVRET'), T('20261212', '-62.10', 'CB POINT P LILLE')), d)
  assert.deepEqual(r.map(m => m.state), ['note', 'note', 'ecarte', 'ecarte', 'neuf']); assert.match(r[1].why!, /Prix changé/); assert.equal(r[4].cat, 'Matériaux'); assert.equal(r[4].projectId, 'dcr')
  // L'abonnement sert une fois par mois, et deux mois de suite
  assert.deepEqual(state(S(T('20261105', '-29.99', 'PRLV OVH'), T('20261205', '-29.99', 'PRLV OVH'), T('20261207', '-29.99', 'PRLV OVH')), d), ['note', 'note', 'neuf'])
  const d2 = apply(d, r); assert.deepEqual(state(S(T('20261206', '-29.99', 'PRLV OVH')), d2), ['vu'])
})
test('trésorerie : solde, sorties prévues, clients à part, alerte avant zéro', () => {
  const now = '2026-12-30', d = D({ sync: [{ id: SOLDE, projectId: '', at: now, bank: { amount: 100000, date: '2026-12-28' } }], money: [M('a', { date: '2026-12-29', amount: 10000 }), M('vieux', { date: '2026-12-20', amount: 99999 }), M('stripe-x', { kind: 'income', date: '2026-12-29', amount: 77777 }), M('loyer', { repeat: 'monthly', date: '2026-12-05', amount: 60000 }), M('cli', { kind: 'income', open: true, amount: 500000, date: '2026-12-01', due: '2027-01-20' }), M('four', { open: true, amount: 20000, date: '2026-12-10', due: '2026-12-15' })] }), t = treso(d, now)!
  assert.equal(t.today, 90000); assert.equal(t.d30[0], 10000); assert.equal(t.d30[1], 510000); assert.equal(t.dry, '2027-02-05'); assert.equal(t.low.amount, -110000); assert.equal(treso(D({}), now), null)
  const f = runAgent('ventes', d, now).find(x => x.key === 'tz')!; assert.match(f.title, /37 jours/); assert.match(wise('combien il me reste sur le compte ?', d, now)!.text, /900/)
})
/** Exports reconstitués d’après la forme des fichiers de chaque banque ; données inventées */
const F:Record<string,string>={
'Crédit Agricole':`Téléchargement du 30/12/2026;\n\n;\nCompte de Dépôt carte n° 12345678901;\nSolde au 30/12/2026 1 234,56 €\n\nListe des opérations du compte entre le 01/12/2026 et le 30/12/2026;\n\nDate;Libellé;Débit euros;Crédit euros;\n30/12/2026;"PAIEMENT PAR CARTE\nX1234 CARREFOUR LILLE 29/12";23,45;;\n29/12/2026;"VIREMENT EN VOTRE FAVEUR\nCOMMUNE EXEMPLE";;1 200,00;`,
'BNP':`Compte de chèques;Compte de chèques;****1234;30/12/2026;;1 234,56\n28/12/2026;PAIEMENT CB;CB BOULANGERIE;FACTURE CARTE DU 271226 BOULANGERIE LILLE;27/12/2026;-4,50\n29/12/2026;VIR SEPA RECU;DUPONT;VIR SEPA RECU /DE DUPONT /MOTIF F-2026-002;29/12/2026;300,00`,
'BNP2':`Date operation;Libelle court;Type operation;Libelle operation;Montant operation en euro\n28/12/2026;;Carte;CB BOULANGERIE;-4,50`,
'Société Générale':`="0123456789";01/12/2026;30/12/2026;\nDate de l'opération;Libellé;Détail de l'écriture;Montant de l'opération;Devise\n28/12/2026;CARTE X1234 27/12;CARTE X1234 27/12 LEROY MERLIN;-56,20;EUR`,
'CIC':`Date;Date de valeur;Débit;Crédit;Libellé;Solde\n28/12/2026;28/12/2026;-12,00;;PRLV SEPA FREE;500,00\n29/12/2026;29/12/2026;;80,00;VIR MARTIN;580,00`,
'Boursorama':`dateOp;dateVal;label;category;categoryParent;supplierFound;amount;comment;accountNum;accountLabel;accountbalance\n2026-12-28;2026-12-28;"CARTE 27/12/26 AMAZON CB*1234";"Achats";"Vie";"amazon";"-1 045,90";;0001;BoursoBank;1234.56`,
'Qonto':`Statut,Date de la valeur (UTC),Date de l'opération (UTC),Date de la valeur (local),Date de l'opération (local),Montant total (TTC),Devise,Nom de la contrepartie,Méthode de paiement,Référence\nExécuté,28-12-2026 10:00:00,28-12-2026 10:00:00,28-12-2026 11:00:00,28-12-2026 11:00:00,"-29,00",EUR,OVH,Prélèvement,FR123`,
'LCL':`28/12/2026;-12,50;Carte;;CB SNCF;0;\n29/12/2026;100,00;Virement;;VIR DUPONT;0;`,
'Banque Postale':`Numéro Compte   ;1234567A\nType         ;CCP\nCompte tenu en  ;euros\nDate            ;30/12/2026\nSolde (EUROS)   ;1234,56\n\nDate;Libellé;Montant(EUROS)\n28/12/2026;"ACHAT CB SUPER U 27.12.26";-45,10`,
'Revolut':`Type,Product,Started Date,Completed Date,Description,Amount,Fee,Currency,State,Balance\nCARD_PAYMENT,Current,2026-12-28 10:00:00,2026-12-28 12:00:00,Uber,-12.40,0.00,EUR,COMPLETED,100.00\nCARD_PAYMENT,Current,2026-12-29 10:00:00,,Annulé,-9.00,0.00,EUR,REVERTED,100.00`,
'N26':`"Booking Date","Value Date","Partner Name","Partner Iban",Type,"Payment Reference","Account Name","Amount (EUR)","Original Amount","Original Currency","Exchange Rate"\n2026-12-28,2026-12-28,Lidl,,Presentment,,Main,-8.75,,,`,
'Caisse Epargne':`Date de comptabilisation;Libelle simplifie;Libelle operation;Reference;Informations complementaires;Type operation;Categorie;Sous categorie;Debit;Credit;Date operation;Date de valeur;Pointage operation\n28/12/2026;SFR;PRLV SFR;REF1;MANDAT 9;Prelevement;Abo;Tel;-39,99;;28/12/2026;28/12/2026;0`,
'Shine':`Date de la valeur,Date de l'opération,Type,Libellé,Débit,Crédit,Solde\n28/12/2026,28/12/2026,Carte,NOTION,"10,00",,"200,00"`,
}
const WANT: Record<string, [string, number][]> = { 'Crédit Agricole': [['2026-12-30', -2345], ['2026-12-29', 120000]], BNP: [['2026-12-28', -450], ['2026-12-29', 30000]], BNP2: [['2026-12-28', -450]], 'Société Générale': [['2026-12-28', -5620]], CIC: [['2026-12-28', -1200], ['2026-12-29', 8000]], Boursorama: [['2026-12-28', -104590]], Qonto: [['2026-12-28', -2900]], LCL: [['2026-12-28', -1250], ['2026-12-29', 10000]], 'Banque Postale': [['2026-12-28', -4510]], Revolut: [['2026-12-28', -1240]], N26: [['2026-12-28', -875]], 'Caisse Epargne': [['2026-12-28', -3999]], Shine: [['2026-12-28', -1000]] }
test('treize présentations de relevés sont lues, soldes compris', async () => {
  for (const [k, t] of Object.entries(F)) { const p = await readFile(new File([t], 'a.csv')), r = p.sheets.map(s => readRows(s.rows)).find(Boolean); assert.ok(r, k); assert.deepEqual(r.lines.map(l => [l.date, l.amount]), WANT[k], k); assert.equal(r.odd.length, 0, k + r.odd); if (k === 'Crédit Agricole' || k === 'Banque Postale') assert.deepEqual(r.balance, { amount: 123456, date: '2026-12-30' }, k); if (k === 'CIC') assert.equal(r.balance!.amount, 58000) }
})
