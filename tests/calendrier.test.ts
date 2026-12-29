import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, writeFileSync } from 'node:fs'
import { calCells, calCsv, calHead, calNew, calPlan, calRows, timeOf, type CalOpts } from '../src/lib/calfile.ts'
import { fillXlsx } from '../src/lib/calxlsx.ts'
import { moneyHead, moneyNew, moneyPlan, moneyRows, MONEY_COLS } from '../src/lib/moneyfile.ts'
import { toCsv } from '../src/lib/calfile.ts'
import { table } from '../src/lib/amazon.ts'
import { COLLS, type Data } from '../src/types.ts'

const now = '2026-12-29', P = (id: string, name: string) => ({ id, name, status: 'actif', color: '#111', kind: 'btp', createdAt: now }) as any
const base = (x: Partial<Data> = {}) => ({ ...Object.fromEntries(COLLS.map(c => [c, []])), projects: [P('dcr', 'DCR'), P('ry', 'RYTU')], ...x }) as unknown as Data
const H = ['Type', 'Projet', 'Titre', 'Date', 'Heure', 'Durée (min)', 'Date de fin', 'Lieu', 'Avec qui', 'Priorité', 'État', 'Répétition', 'Montant (€)', 'Notes', 'Référence YAK']
const run = (rows: string[][], d: Data, o?: CalOpts) => calPlan(rows, calHead(rows)!, d, now, o)
/** Enregistre ce que l'import propose, comme la page */
const keep = (d: Data, l: ReturnType<typeof calPlan>['list']) => { const o = structuredClone(d) as any; let n = 0; for (const c of l) { if (c.skip || c.dup) continue; if (c.id) Object.assign(o[c.coll].find((x: any) => x.id === c.id), c.part); else o[c.coll].push(calNew(c, `n${n++}`, now + 'T10:00:00Z')) } return o as Data }
const full: string[][] = [H,
  ['Rendez-vous', 'DCR', 'Réunion', '04/01/2027', '9h30', '1h30', '', 'Paris', 'Mairie', '', 'À faire', '', '', 'Plans; "A3"', ''],
  ['Tâche', 'rytu', 'Mise à jour', '15 janvier 2027', '', '', '', '', 'Yann', 'Haute', 'En cours', 'Toutes les semaines', '', '', ''],
  ['Échéance', 'DCR', 'Assurance', '15/01/2027', '', '', '', '', '', '', '', 'Tous les ans', '1 850,00', '', ''],
  ['Publication', '', 'Photo', '07/01/2027', '', '', '', '', '', '', '', '', '', '', ''],
  ['Chantier', 'DCR', 'École', '11/01/2027', '', '', '05/03/2027', 'Paris', 'Mairie', '', 'En cours', '', '48000', '', ''],
  ['Livraison', 'RYTU', 'Boîtes', '20/01/2027', '', '', '', '', 'Usine', '', '', '', '1240', '', ''],
  ['Facture à payer', 'DCR', 'Hébergement', '13/01/2027', '', '', '', '', 'OVH', '', '', '', '35,88', '', ''],
  ['Facture à encaisser', 'DCR', 'Situation 1', '30/01/2027', '', '', '', '', 'Mairie', '', '', '', '12000', '', '']]

test('calendrier : les huit types entrent, un second import ne change rien', () => {
  const d0 = base(), a = run(full, d0); assert.equal(a.list.length, 8); assert.ok(a.list.every(c => c.fresh && !c.skip && !c.warn), JSON.stringify(a.list.map(c => [c.title, c.skip, c.warn])))
  const d = keep(d0, a.list), r = d.items.find(i => i.type === 'rdv')!; assert.deepEqual([r.start, r.at, r.dur, r.client, r.projectId, r.note], ['2027-01-04', '09:30', 90, 'Mairie', 'dcr', 'Plans; "A3"'])
  assert.deepEqual([d.tasks[0].due, d.tasks[0].anchor, d.tasks[0].high, d.tasks[0].doing, d.tasks[0].repeat, d.tasks[0].projectId], ['2027-01-15', '2027-01-15', true, true, 'weekly', 'ry'])
  assert.deepEqual([d.deadlines[0].repeat, d.deadlines[0].amount, d.money.map(m => [m.kind, m.open, m.amount, m.due])], ['yearly', 185000, [['expense', true, 3588, '2027-01-13'], ['income', true, 1200000, '2027-01-30']]])
  const c = d.items.find(i => i.type === 'chantier')!; assert.deepEqual([c.start, c.end, c.amount, c.state], ['2027-01-11', '2027-03-05', 4800000, 'encours'])
  assert.deepEqual(run(full, d).list.map(c => c.skip), Array(8).fill('déjà à jour'))
})
test('calendrier : export CSV puis import, aller-retour sans aucun changement', () => {
  const d = keep(base(), run(full, base()).list), csv = calCsv(calRows(d)), back = table(csv); assert.equal(back.length, 9); const p = run(back, d); assert.deepEqual(p.list.map(c => c.skip), Array(8).fill('déjà à jour'))
  // une date et un titre changés dans Excel retrouvent la même fiche
  const i = back.findIndex(r => r[2] === 'Réunion'); back[i][2] = 'Réunion de chantier'; back[i][3] = '06/01/2027'; back[i][4] = '-'; const q = run(back, d).list.filter(c => !c.skip); assert.equal(q.length, 1); assert.ok(!q[0].fresh); assert.deepEqual(q[0].diff, ['Titre : Réunion → Réunion de chantier', 'Date : 04/01/2027 → 06/01/2027', 'Heure : 09:30 → vide']); const e = keep(d, q).items.find(x => x.type === 'rdv')!; assert.deepEqual([e.start, e.at, e.dur], ['2027-01-06', undefined, 90])
})
test('calendrier : ce qui ne va pas est dit, jamais inventé', () => {
  const p = run([H, ['Tâche', 'Inconnu', 'A', '04/01/2027'], ['Tâche', '', 'B', '31/02/2027'], ['Machin', '', 'C', '04/01/2027'], ['Tâche', '', '', '04/01/2027'], ['Facture à payer', '', 'D', '04/01/2027'], ['Tâche', '', 'Exemple : X', '04/01/2027'], ['Tâche', '', 'E', '04/01/2027'], ['Tâche', '', 'E', '04/01/2027'], ['Tâche', '', 'F', ''], ['Tâche', '', 'G', '04/01/2027', '', '', '', '', '', '', 'Annulé', 'Tous les ans']], base())
  assert.deepEqual(p.list.map(c => c.skip ?? (c.dup ? 'doublon' : 'ok')), ['projet inconnu : Inconnu', 'date illisible : 31/02/2027', 'type inconnu : Machin', 'titre manquant', 'montant manquant', 'ok', 'doublon', 'date manquante', 'ok']); assert.deepEqual(p.unknown, [['Inconnu', 1]]); assert.equal(p.samples, 1); assert.match(p.list[8].warn!, /Annulé.*Tous les ans|Tous les ans.*Annulé/)
  assert.equal(run([H, ['Tâche', 'Inconnu', 'A', '04/01/2027']], base(), { alias: { Inconnu: 'dcr' } }).list[0].projectId, 'dcr')
  assert.deepEqual(run([H, ['Tâche', '', 'A', '04/01/2027'], ['Tâche', 'RYTU', 'B', '04/01/2027']], base(), { only: 'dcr' }).list.map(c => c.skip ?? c.projectId), ['dcr', 'autre projet'])
  assert.equal(run([H, ['Tâche', 'DCR', 'A', '04/01/2027']], base(), { can: () => false }).list[0].skip, 'dossier en lecture seule')
})
test('calendrier : une tâche répétée terminée avance, et réimporter ne la fait pas avancer deux fois', () => {
  const d = base({ tasks: [{ id: 't', title: 'Point', due: '2026-12-28', repeat: 'weekly', anchor: '2026-12-28', done: false, createdAt: now }] as any }), f = [H, ['Tâche', '', 'Point', '28/12/2026', '', '', '', '', '', '', 'Terminé', 'Toutes les semaines', '', '', 't']], a = run(f, d).list; assert.equal(a[0].part.due, '2027-01-04'); assert.equal(a[0].part.done, undefined)
  assert.equal(run(f, keep(d, a)).list[0].skip, 'déjà à jour')
})
test('calendrier : colonnes dans un autre ordre, sans type', () => {
  const p = run([['Mon planning'], ['Date', 'Heure', 'Objet', 'Client'], ['2027-01-05', '14:00', 'Visite', 'Dupont'], ['2027-01-06', '', 'Rappeler', '']], base()); assert.deepEqual(p.list.map(c => [c.type, c.title, c.date]), [['rdv', 'Visite', '2027-01-05'], ['tache', 'Rappeler', '2027-01-06']])
  assert.deepEqual(['9h30', '09:30:00', '9 h', '0.395833', '25:00', 'midi'].map(timeOf), ['09:30', '09:30', '09:00', '09:30', undefined, undefined])
})
test('calendrier : le classeur Excel garde sa structure', () => {
  const d = keep(base(), run(full, base()).list), m = new Uint8Array(readFileSync('src/assets/modele-calendrier.xlsx')), b = fillXlsx(m, ['DCR', 'A & B <x>'], calCells(calRows(d))); assert.ok(b.length > 10_000); if (process.env.SORTIE) writeFileSync(process.env.SORTIE, b)
})

const HM = MONEY_COLS.map(c => c[1]), mrun = (r: string[][], d: Data, o?: CalOpts) => moneyPlan(r, moneyHead(r)!, d, now, o), mkeep = (d: Data, l: ReturnType<typeof moneyPlan>['list']) => { const o = structuredClone(d); let n = 0; for (const c of l) { if (c.skip || c.dup) continue; if (c.id) Object.assign(o.money.find(x => x.id === c.id)!, c.part); else o.money.push(moneyNew(c, 'm' + n++, now + 'T10:00:00Z')) } return o }
test('argent : import, second import et aller-retour CSV sans changement', () => {
  const f = [HM, ['Revenu', 'DCR', 'Situation n° 2', '1 450,00', '04/12/2026', 'Mairie', 'F-12', '', '20', 'Oui'], ['Dépense', 'RYTU', 'Outil', '110', '09/02/2026', 'Éditeur', '', 'Logiciels', '0,2', 'Oui', '', 'Tous les ans', '', 'https://x.fr/f.pdf'], ['Revenu', 'DCR', 'Solde école', '900', '20/12/2026', 'Mairie', 'F-13', '', '', 'Non', '20/01/2027'], ['', 'DCR', 'Sans sens', '10', '01/12/2026'], ['', '', 'Remise', '-12,50', '01/12/2026'], ['Dépense', '', 'Exemple : x', '1', '01/12/2026']]
  const a = mrun(f, base()); assert.equal(a.samples, 1); assert.deepEqual(a.list.map(c => c.skip ?? 'ok'), ['ok', 'ok', 'ok', 'sens manquant : Revenu ou Dépense', 'ok']); const d = mkeep(base(), a.list)
  assert.deepEqual(d.money.map(m => [m.kind, m.amount, m.vat, m.repeat, m.open, m.due, m.anchor]), [['income', 145000, 20, 'none', undefined, undefined, undefined], ['expense', 11000, 20, 'yearly', undefined, undefined, '2026-02-09'], ['income', 90000, undefined, 'none', true, '2027-01-20', undefined], ['expense', 1250, undefined, 'none', undefined, undefined, undefined]])
  assert.deepEqual(mrun(f, d).list.map(c => c.skip), ['déjà à jour', 'déjà à jour', 'déjà à jour', 'sens manquant : Revenu ou Dépense', 'déjà à jour'])
  const back = table(toCsv(HM, moneyRows(d) as any)); assert.deepEqual(mrun(back, d).list.map(c => c.skip), Array(4).fill('déjà à jour'))
  const i = back.findIndex(r => r[2] === 'Solde école'); back[i][9] = 'Oui'; const q = mrun(back, d).list.filter(c => !c.skip); assert.equal(q.length, 1); const m = mkeep(d, q).money.find(x => x.label === 'Solde école')!; assert.deepEqual([m.open, m.date, m.issued, m.due], [undefined, now, '2026-12-20', undefined])
})
test('argent : relevé de banque à deux colonnes', () => { assert.deepEqual(mrun([['Date', 'Libellé', 'Débit', 'Crédit'], ['01/12/2026', 'Loyer', '800,00', ''], ['02/12/2026', 'Virement', '', '1200']], base()).list.map(c => [c.part.kind, c.part.amount]), [['expense', 80000], ['income', 120000]]) })
