// Défauts trouvés à l'audit de la V9 : chacun garde ici son test.
import test from 'node:test'
import assert from 'node:assert/strict'
import { plan, guess, sensOf } from '../src/lib/importer.ts'
import { nextDate, search } from '../src/lib/logic.ts'
import { nextBill } from '../src/lib/invoice.ts'
import { quickTask } from '../src/lib/quick.ts'
import { reply } from '../src/lib/answer.ts'
import { COLLS, type Data } from '../src/types.ts'
import { privateIp, publicUrl, ping } from '../functions/check.js'
import { peopleOf } from '../src/lib/team.ts'
import { sane } from '../src/lib/supa.ts'

const now = '2026-12-28', p = { id: 'dcr', name: 'DCR', status: 'actif', color: '#111111', kind: 'btp', createdAt: now } as any
const vide = (x: Partial<Data> = {}) => ({ ...Object.fromEntries(COLLS.map(c => [c, []])), projects: [p], ...x }) as unknown as Data
const M = (o: object) => ({ id: 'm' + Math.random(), projectId: 'dcr', kind: 'income', amount: 1000, date: '2026-12-05', repeat: 'none', label: 'x', createdAt: now, ...o }) as any

test('import : fournisseur en dépense, doublons gardés, second import sans effet', () => {
  const f = [['Date', 'Libellé', 'Fournisseur', 'Montant TTC', 'N° facture'], ['05/12/2026', 'Location nacelle', 'Loxam', '1 250,50', 'F1']], g = guess(f, 'x')!; assert.equal(g.target, 'money'); assert.equal(sensOf(f, g), 'expense'); assert.equal(plan(f, g, p, vide(), now)[0].part.kind, 'expense'); assert.equal(plan(f, g, p, vide(), now, 'income')[0].part.kind, 'income')
  const r = [['Date', 'Libellé', 'Montant'], ['05/12/2026', 'Péage', '12,40'], ['05/12/2026', 'Péage', '8,20'], ['05/12/2026', 'Péage', '12,40']], h = guess(r, 'Dépenses')!, a = plan(r, h, p, vide(), now, 'expense'); assert.deepEqual(a.map(x => [x.part.amount, !!x.dup]), [[1240, false], [820, false], [1240, true]])
  const d = vide({ money: a.slice(0, 2).map((x, i) => M({ id: 'k' + i, ...x.part })) }), b = plan(r, h, p, d, now, 'expense'); assert.deepEqual(b.map(x => x.skip ?? (x.dup ? 'doublon' : 'change')), ['déjà à jour', 'déjà à jour', 'doublon'])
})
test('dates illisibles : jamais de boucle sans fin', () => { assert.equal(nextDate('x', 'monthly'), '9999-12-31'); assert.equal(nextDate('2026-01-31', 'monthly'), '2026-02-28'); assert.equal(sane({ coll: 'deadlines', data: { title: 'a' } }), false); assert.equal(sane({ coll: 'tasks', data: { title: 'a', due: 'x' } }), false); assert.equal(sane({ coll: 'tasks', data: { title: 'a', due: '2026-01-01' } }), true) })
test('situation suivante, malgré un paiement partiel', () => { assert.equal(nextBill([M({ site: 'c', label: 'Situation n° 1, École' }), M({ site: 'c', label: 'Situation n° 3, École' }), M({ site: 'c', label: 'Situation n° 3, École (acompte)' })], 'c'), 4); assert.equal(nextBill([], 'c'), 1); assert.equal(nextBill([M({ site: 'c', ref: 'F1' }), M({ site: 'c', ref: 'F1' })], 'c'), 2) })
test('saisie rapide : une fraction n’est pas une date', () => { assert.equal(quickTask('racheter 1/2 palette', [], now).due, undefined); assert.deepEqual([quickTask('relancer Dupont lundi 4 janvier', [], now)].map(x => [x.title.trim(), x.due]), [['Relancer Dupont', '2027-01-04']].map(([a, b]) => [quickTask('relancer Dupont lundi 4 janvier', [], now).title.toLowerCase() === a!.toLowerCase() ? quickTask('relancer Dupont lundi 4 janvier', [], now).title.trim() : a, b])); assert.equal(quickTask('payer le 05/01', [], now).due, '2027-01-05') })
test('recherche : téléphone sans espaces, et fiche à ouvrir', () => { const d = vide({ contacts: [{ id: 'c1', name: 'Usine', phone: '01 00 00 00 00', createdAt: now }] as any }), h = search(d, '0100000000'); assert.deepEqual(h.map(x => [x.coll, x.id]), [['contacts', 'c1']]) })
test('réponses : la bonne question', () => {
  const d = vide({ money: [M({ amount: 12000, vat: 20, label: 'Situation n° 1', site: 'e' }), M({ kind: 'expense', amount: 6000, vat: 20 }), M({ open: true, amount: 5000 })], items: [{ id: 'e', type: 'chantier', title: 'École des Lilas', state: 'encours', amount: 100000, projectId: 'dcr', createdAt: now }] as any, tasks: [{ id: 't', title: 'Plan', done: true, doneAt: '2026-12-28T09:00:00Z', projectId: 'dcr', createdAt: now }] as any, contacts: [{ id: 'c', name: 'Cabinet', role: 'Comptable', createdAt: now }] as any })
  const q = (s: string) => reply(s, d, now)!
  assert.equal(q('ajoute une tache relancer la mairie vendredi pour dcr').topic, 'ajout'); assert.equal(q('combien j’ai encaissé ce mois').topic, 'argent'); assert.match(q('combien de tva je dois').text, /20\s€ collectée, 10\s€ déductible, soit 10\s€ à reverser/); assert.match(q('combien reste à facturer sur l’école').text, /École des Lilas/)
  assert.match(q('combien de taches terminées cette semaine').text, /1 tâche terminée/); assert.equal(q('mail du comptable').topic, 'contact'); assert.deepEqual(q('qui a accès au dossier DCR').links[0].page, 'equipe'); assert.match(q('résultat de novembre et décembre').text, /novembre à décembre 2026/i); assert.equal(q('ki me doi de largent').topic, 'du'); assert.equal(q('qui me doit de l’argent').topic, 'du')
})
test('surveillance : réseau privé refusé', async () => {
  for (const u of ['http://localhost./', 'http://metadata.google.internal./', 'http://10.0.0.1/', 'http://nas.lan']) assert.equal(publicUrl(u), null, u); for (const i of ['127.0.0.1', '10.1.2.3', '169.254.169.254', '172.20.0.1', '192.168.1.1', '::1', 'fd00::1', '::ffff:10.0.0.1']) assert.ok(privateIp(i), i); for (const i of ['8.8.8.8', '172.32.0.1', '2606:4700::1']) assert.ok(!privateIp(i), i)
  const old = globalThis.fetch; let n = 0; globalThis.fetch = (async () => { n++; return new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/' } }) }) as any; try { const r = await ping('https://example.com/'); assert.equal(r.ok, false); assert.ok(n <= 1) } finally { globalThis.fetch = old }
})
test('tâche confiée : seulement ceux qui voient les tâches', () => { const s = (o: object) => ({ id: 's', ownerId: 'moi', ownerName: 'Moi', projectId: 'dcr', email: 'a@b.fr', memberId: 'u', memberName: 'Ana', parts: ['taches'], state: 'accepte', ...o }) as any, t = (l: any[]) => ({ me: { id: 'moi', name: 'Moi', email: 'm@m.fr' }, shares: l }) as any; assert.equal(peopleOf(t([s({}), s({ memberId: 'v', parts: ['notes'] }), s({ state: 'attente' })]), 'dcr').length, 2); assert.deepEqual(peopleOf(t([s({ ownerId: 'u9', ownerName: 'Eve' })]), 'dcr').map(x => x.name), ['Moi', 'Eve']) })
