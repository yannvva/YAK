import test from 'node:test'
import assert from 'node:assert/strict'
import { agenda, findTargets, planUpdate } from '../src/lib/change.ts'
import { reply } from '../src/lib/answer.ts'
import { blocks, makeDocx, makeXlsx, typed } from '../src/lib/makefile.ts'
import { tabOf, tabsIn } from '../src/lib/exports.ts'
import { urlsIn } from '../src/lib/web.ts'
import { strFromU8, unzipSync } from 'fflate'
const E = () => Object.fromEntries('projects tasks deadlines money docs contacts companies mailboxes notes secrets checks sync journal items agents memories skills chats usage ai shared follows comments meta trash library'.split(' ').map(k => [k, []])) as any
const d = { ...E(), projects: [{ id: 'pl', name: 'Plele', status: 'actif', color: '', createdAt: '' }, { id: 'dcr', name: 'DCR', status: 'actif', color: '', createdAt: '' }], contacts: [{ id: 'c1', name: 'Marie Dupont', createdAt: '' }], tasks: [{ id: 't', title: 'Payer OVH', projectId: 'dcr', due: '2026-12-30', done: false, createdAt: '' }], money: [{ id: 'm1', label: 'Vente', kind: 'income', amount: 10000, date: '2026-12-02', repeat: 'none', projectId: 'pl', createdAt: '' }, { id: 'm2', label: 'OVH', kind: 'expense', amount: 2500, date: '2026-12-03', repeat: 'none', projectId: 'dcr', createdAt: '' }, { id: 'm3', label: 'F1', kind: 'income', amount: 5000, date: '2026-12-01', due: '2026-12-10', open: true, repeat: 'none', projectId: 'dcr', createdAt: '' }] }, now = '2026-12-29'
test('rendez-vous dits simplement', () => {
  const a = (q: string, c = '10:00') => { const x = agenda(q, d, now, c); return x && [x.title, x.project, x.date, x.set] }
  assert.deepEqual(a('Yak met un rdv plele a 15h00 dans le calendrier'), ['Rendez-vous Plele', 'Plele', '2026-12-29', 'heure=15:00']); assert.equal(a('mets un rdv plele à 9h')![2], '2026-12-30')
  assert.deepEqual(a('ajoute une réunion avec Paul demain à 9h30 pour DCR pendant 2h'), ['Réunion avec Paul', 'DCR', '2026-12-30', 'heure=09:30; durée=2h; avec=Paul'])
  assert.deepEqual(a('cale un appel vendredi de 14h à 15h30'), ['Appel', '', '2027-01-01', 'heure=14:00; durée=90 min']); assert.equal(a('rdv dentiste le 12/01 à 8h15')![0], 'Dentiste')
  for (const q of ['quels rdv cette semaine ?', 'mes rendez-vous', 'annule le rdv plele', 'combien de réunions']) assert.equal(agenda(q, d, now), null, q)
})
test('modifier projets et contacts, valeur inconnue signalée', () => {
  const t = findTargets(d, 'Marie Dupont')[0], p = planUpdate({ title: '', set: 'email=marie@x.fr; téléphone=06', date: '', project: '' }, d, now, t); assert.equal(t.coll, 'contacts'); assert.deepEqual(p.part, { email: 'marie@x.fr', phone: '06' })
  const q = planUpdate({ title: '', set: 'état=en pause; site=javascript:x; id=z', date: '', project: '' }, d, now, findTargets(d, 'Plele')[0]); assert.deepEqual(q.part, { status: 'pause' })
})
test('exports et relevé sans IA', () => {
  const r = reply('Exporte les tâches de DCR en Excel', d, now)!; assert.equal(r.acts[0].type, 'export'); assert.match(r.acts[0].set!, /format=excel; contenu=taches/); assert.equal(r.acts[0].project, 'DCR'); assert.deepEqual(tabOf('taches', d, 'dcr').rows.map(x => x[0]), ['Payer OVH'])
  const s = reply('fais-moi le relevé du mois', d, now)!; assert.match(s.text, /\*\*75\s€\*\* de résultat/); assert.match(s.text, /en retard/); assert.ok(blocks(s.text).some(b => b.k === 'table'))
})
test('fichiers : contenu exact, texte protégé', () => {
  const z = unzipSync(makeXlsx(tabsIn('| A | Montant |\n|---|---|\n| <x>&=1+1 | 2,50 € |\n| b | 3 € |', 'T'))), x = strFromU8(z['xl/worksheets/sheet1.xml']); assert.match(x, /&lt;x&gt;&amp;=1\+1/); assert.match(x, /<v>2\.5<\/v>/); assert.match(x, /SUBTOTAL\(109,B2:B3\)/); assert.ok(!/<f>1\+1/.test(x))
  assert.match(strFromU8(unzipSync(makeDocx('T', '## P\n\n- **a** b'))['word/document.xml']), /Heading1.*<w:b\/>/s); assert.deepEqual(typed('03/01/2027'), { d: '2027-01-03' }); assert.equal(typed('0612345678'), '0612345678'); assert.deepEqual(typed('1 250,50 €'), { eur: 1250.5 })
})
test('adresses citées, pas les e-mails', () => { assert.deepEqual(urlsIn('lis plele.fr/evenements, puis https://a.com/x?y=1. écris à moi@site.fr'), ['https://plele.fr/evenements', 'https://a.com/x?y=1']) })
test('petites phrases : une réponse juste, pas « rien trouvé »', () => { assert.match(reply('ca va ?', d, now)!.text, /Ça va/); assert.match(reply('calendrier tu as acces ?', d, now)!.text, /calendrier/); assert.match(reply('Bonjour', d, now)!.text, /Bonjour/); assert.match(reply('que sais-tu faire ?', d, now)!.text, /Planifier/); assert.ok(!/calendrier/.test(reply('mot de passe instagram ?', d, now)?.text ?? '')); assert.match(reply('plele', d, now)!.text, /Plele/) })
