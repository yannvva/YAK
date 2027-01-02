import test from 'node:test'
import assert from 'node:assert/strict'
import { freedBy, holiday, workday, launch, lockTasks, loopsBack, PROC0, proceduresOf, procBy, runsOf, suits, unlockPart } from '../src/lib/enchaine.ts'
import { addTime, ahead, hm, paceOf, spentOn, toMin, yieldOf } from '../src/lib/mesure.ts'
import { arm, dislikes, factsFor, gradeOf, heed, pending, RULES0, THEN, tick, toValidate, WHEN } from '../src/lib/regles.ts'
import { monday, reviewDue, reviewOf } from '../src/lib/revue.ts'
import { COLLS, KINDS, type Kind } from '../src/types.ts'
const now = '2026-12-30', at = '2026-12-30T09:00:00.000Z', P = (id: string, kind: Kind, x = {}) => ({ id, name: id, kind, status: 'actif', url: `https://${id}.fr`, links: [], createdAt: at, ...x })
const D = (x: object = {}): any => ({ ...Object.fromEntries(COLLS.map(c => [c, []])), projects: [P('ours', 'boutique'), P('amz', 'amazon'), P('appli', 'app'), P('site', 'site'), P('bat', 'btp')], ...x }), T = (id: string, x = {}): any => ({ id, title: id, done: false, createdAt: at, ...x }), I = (id: string, type: string, x = {}): any => ({ id, type, title: id, state: 'actif', createdAt: at, ...x })
const rule = (id: string, d: any, x = {}) => ({ ...arm({ ...RULES0.find(r => r.id === id)!, ...x } as any, d, now, '2026-12-01T00:00:00.000Z') })

test('tâches liées : attente calculée, libération, aucune boucle', () => {
  const l = [T('a'), T('b', { needs: ['a'] }), T('c', { needs: ['a', 'b', 'disparue'] })], k = lockTasks(l)
  assert.equal(k[1].locked, true); assert.match(k[2].wait!, /et 1 autre/); assert.deepEqual(unlockPart(k[1]), l[1]); assert.ok(loopsBack('a', 'c', l)); assert.ok(!loopsBack('c', 'a', l)); assert.deepEqual(freedBy('a', l).map(t => t.id), ['b'])
  assert.ok(!lockTasks([{ ...l[0], done: true }, l[1]])[1].locked)
})
test('procédures : chaque métier en a, les étapes ne tournent pas en rond', () => {
  for (const k of Object.keys(KINDS) as Kind[]) assert.ok(PROC0.filter(p => suits(p, k)).length >= 3, k)
  for (const p of PROC0) p.proc!.forEach((s, i) => { for (const n of s.after ?? []) assert.ok(n < i, `${p.id} ${i}`) })
  assert.ok(!suits(PROC0.find(p => p.id === 'pr-chantier')!, 'boutique')); assert.equal(procBy('mise en ligne', D())!.id, 'pr-ligne')
  const mine = { ...PROC0[0], title: 'Client à moi' }; assert.equal(proceduresOf(D({ items: [mine] }))[0].title, 'Client à moi')
})
test('lancement : jours ouvrés, dates passées ramenées, étape retirée', () => {
  const p = PROC0.find(p => p.id === 'pr-ligne')!, l = launch(p, { date: '2027-01-15', now, run: 'r', at, name: 'V2', projectId: 'appli', on: i => i !== 3 })
  assert.equal(l.length, 6); assert.deepEqual(l.find(t => t.id === 'r-4')!.needs, ['r-1', 'r-2']); assert.ok(l.every(t => ![0, 6].includes(new Date(t.due + 'T12:00').getDay())) && l.every(t => t.due! >= now)); assert.equal(l[0].title.endsWith(' : V2'), true)
  const r = runsOf(lockTasks(l)); assert.equal(r[0].next!.id, 'r-0')
})
test('jours fériés français', () => { for (const d of ['2027-01-01', '2027-03-29', '2027-05-06', '2027-05-17', '2026-04-06']) assert.ok(holiday(d), d); assert.ok(!holiday('2027-01-04')); assert.equal(workday('2027-01-01', false), '2027-01-04'); assert.equal(workday('2027-01-01', true), '2026-12-31') })
test('règles : chaque métier est couvert, chaque règle sait agir', () => {
  for (const k of Object.keys(KINDS) as Kind[]) assert.ok(RULES0.filter(r => suits(r, k)).length >= 5, k)
  for (const r of RULES0) for (const t of r.rule!.then) { assert.ok(WHEN[r.rule!.when].can.includes(t.do), r.id); assert.ok(THEN[t.do]); if (t.proc) assert.ok(PROC0.some(p => p.id === t.proc)) }
})
test('devis accepté : chantier au bâtiment, réunion de lancement ailleurs', () => {
  const dv = (id: string, projectId: string) => I(id, 'piece', { pk: 'devis', state: 'accepte', projectId, title: id, client: 'X', lines: [{ t: 'a', q: 1, u: 'u', p: 100000, v: 20 }] }), base = D(), d = D({ items: [rule('rg-devis', base), rule('rg-mission', base), dv('d1', 'bat'), dv('d2', 'appli')] }), t = tick(d, now, at)
  assert.equal(t.ask.length, 2); const [a, b] = ['bat', 'appli'].map(p => t.ask.find(i => i.projectId === p)!)
  assert.ok(a.todo!.some(x => /chantier/i.test(x.t))); assert.ok(!b.todo!.some(x => /chantier/i.test(x.t))); assert.ok(b.todo!.some(x => /acompte/.test(x.t))); assert.ok(b.todo!.some(x => /Réunion de lancement/.test(x.t)))
  assert.equal(tick({ ...d, items: [...d.items, ...t.ask] }, now, at).ask.length, 0, 'jamais deux fois')
  assert.equal(tick(D({ items: [rule('rg-devis', d), dv('d1', 'bat')] }), now, at).ask.length, 0, 'le passé ne déclenche rien')
})
test('boutique, Amazon, site, réseaux : chacun sa règle', () => {
  const sales = (d30: number, prev30: number) => ({ id: 's', projectId: 'ours', at, sales: { live: true, d30, prev30, disputes: [] } }), base = D(), d = D({
    sync: [sales(50000, 100000), { id: 'g', projectId: 'appli', at, github: { commits: [], run: { name: 'Tests', status: 'completed', result: 'failure', at, url: '', branch: 'main' } } }],
    checks: [{ id: 'site', url: 'https://site.fr', ok: true, checkedAt: at, domainExpires: '2027-01-20T00:00:00Z' }],
    items: [...['rg-ventes', 'rg-stock', 'rg-reassort', 'rg-silence', 'rg-expire', 'rg-tests'].map(r => rule(r, base)), I('p', 'produit', { projectId: 'ours', state: 'vente', stock: 1, low: 5 }), I('o', 'offre', { projectId: 'amz', state: 'vente', stock: 0, sold: 30, price: 2000 }), I('n', 'reseau', { projectId: 'site', last: '2026-12-01' })] })
  const by = Object.fromEntries(tick(d, now, at).ask.map(i => [i.ruleId, i])); assert.deepEqual(Object.keys(by).sort(), ['rg-expire', 'rg-reassort', 'rg-silence', 'rg-stock', 'rg-tests', 'rg-ventes']); assert.match(by['rg-ventes'].why!, /50 % de moins/); assert.match(by['rg-reassort'].todo![0].t, /Commande fournisseur/)
  assert.equal(factsFor(rule('rg-ventes', base), { ...d, sync: [sales(90000, 100000)] }, now).length, 0)
})
test('panne : faite seule, refermée au retour', () => {
  const chk = (ok: boolean, t = at) => ({ id: 'site', url: 'https://site.fr', ok, checkedAt: t, error: 'Erreur 502' }), d = D({ checks: [chk(false)], items: [rule('rg-panne', D())] }), t = tick(d, now, at); assert.equal(t.auto.length, 1); assert.equal(t.auto[0].state, 'fait')
  const bug = (t.auto[0].todo![0].ch[0] as any).item, d2 = { ...d, checks: [chk(true, '2026-12-30T10:00:00.000Z')], items: [...d.items, t.auto[0], bug] }; assert.equal((tick(d2, now, '2026-12-30T10:01:00.000Z').tidy[0] as any).part.state, 'corrige')
})
test('facture payée entre-temps : la proposition disparaît ; trois refus : la règle s’arrête', () => {
  const m = { id: 'f', kind: 'income', open: true, label: 'F1', who: 'Client', amount: 10000, date: '2026-11-01', due: '2026-12-01', repeat: 'none', projectId: 'site', createdAt: at }, r = rule('rg-retard', D()), d = D({ money: [m], items: [r] }), t = tick(d, now, at); assert.equal(t.ask[0].bill, 'f')
  assert.deepEqual(tick({ ...d, money: [{ ...m, open: undefined }], items: [r, t.ask[0]] }, now, at).drop, [t.ask[0].id])
  const no = (n: number, s = 'refuse') => I('x' + n, 'avis', { state: s, ruleId: r.id, decidedAt: `2026-12-2${n}T00:00:00Z` }); assert.equal(tick(D({ items: [r, no(1), no(2), no(3)] }), now, at).stop.length, 1); assert.equal(tick(D({ items: [r, no(1), no(2, 'accepte'), no(3)] }), now, at).stop.length, 0)
})
test('refus appris, note par agent, boîte à valider', () => {
  const act = (title: string, x = {}) => ({ type: 'task', title, detail: '', project: 'ours', date: '', ...x }), no = (n: number) => I('r' + n, 'avis', { state: 'refuse', agentId: 'a-web', act: act('Écrire un article de blog'), decidedAt: at }), chat = (acts: any[], x = {}) => ({ id: 'c', agentId: 'a-web', title: '', updatedAt: at, turns: [{ role: 'user', at, content: 'q' }, { role: 'assistant', at, content: 'r', acts }], ...x })
  const d = D({ items: [no(1), no(2), no(3)], chats: [chat([act('A', { done: true }), act('B', { done: true }), act('C'), act('D', { refused: true })])] }); assert.equal(dislikes(d).length, 1); assert.equal(heed([act('Écrire un article de blog')] as any, dislikes(d), 'fais le point').length, 0); assert.equal(heed([act('Écrire un article de blog')] as any, dislikes(d), 'écris un article').length, 1)
  assert.equal(pending(d, now).length, 1); assert.equal(toValidate(d, now), 1); const g = gradeOf('a-web', d); assert.equal(g.note, 40)
})
test('objectifs, temps, rentabilité', () => {
  const g = (metric: string, target: number, x = {}) => I('g', 'objectif', { start: '2026-12-01', end: '2027-01-30', goal: { metric, target, base: 0 }, projectId: 'ours', ...x }), d = D({ money: [{ id: 'm', kind: 'income', amount: 10000, date: '2026-12-10', repeat: 'none', projectId: 'ours', label: 'v', createdAt: at }] })
  const p = paceOf(g('revenus', 100000), d, now); assert.equal(p.cur, 10000); assert.equal(p.state, 'retard'); assert.equal(paceOf(g('revenus', 9000), d, now).state, 'atteint')
  assert.equal(toMin('1h30'), 90); assert.equal(toMin('1,5 h'), 90); assert.equal(toMin('45'), 45); assert.equal(toMin('abc'), null); assert.equal(hm(125), '2 h 05'); const time = addTime({ time: [['2026-12-30', 30]] }, now, 30); assert.equal(spentOn({ time }), 60)
  const y = yieldOf({ id: 'ours', hour: 3000 } as any, { ...d, tasks: [T('t', { projectId: 'ours', time })] }, '2026-12-01', now); assert.deepEqual([y.min, y.cost, y.real, y.hour], [60, 3000, 7000, 10000])
})
test('prévisions : pour tous les projets, pas seulement les chantiers', () => {
  const run = lockTasks(launch(PROC0.find(p => p.id === 'pr-site')!, { date: '2027-02-10', now, run: 'r', at, projectId: 'site' }).map((t, i) => i ? t : { ...t, due: '2026-12-20' })), d = D({ projects: [P('ours', 'boutique', { goal: 500000 }), P('site', 'site'), P('bat', 'btp')], tasks: run, items: [I('ch', 'chantier', { state: 'encours', start: '2026-11-01', end: '2027-01-10', progress: 40, projectId: 'bat' })] }), k = ahead(d, '2026-12-28').map(a => a.key.slice(0, 3)); for (const x of ['pvm', 'pvr', 'pvc']) assert.ok(k.includes(x), x)
})
test('revue : vendredi, une fois par semaine', () => {
  const tasks = [T('a', { done: true, doneAt: '2026-12-31T10:00:00Z' }), T('b', { due: '2026-12-20' }), T('c')], d = D({ tasks }); assert.equal(monday('2027-01-01'), '2026-12-28'); assert.ok(reviewDue(d, '2027-01-01')); assert.ok(!reviewDue(d, now)); assert.ok(!reviewDue({ ...d, items: [I('r', 'revue', { start: '2027-01-01' })] }, '2027-01-02'))
  const r = reviewOf(d, '2027-01-01'); assert.deepEqual([r.done.length, r.late.length], [1, 1])
})
test('sauvegarde : règles, propositions, objectifs et temps reviennent ; une écriture piégée est retirée', async () => {
  const { readBackup } = await import('../src/lib/backup.ts'), dv = I('d1', 'piece', { pk: 'devis', state: 'accepte', projectId: 'bat', lines: [{ t: 'a', q: 1, u: 'u', p: 100000, v: 20 }] }), t = tick(D({ items: [rule('rg-devis', D()), dv] }), now, at), color = '#112233'
  const make = (items: any[]) => readBackup(JSON.stringify({ app: 'yak', data: { projects: [{ ...P('bat', 'btp', { hour: 3500 }), color }], items, tasks: lockTasks([T('a', { time: [[now, 30]] }), T('b', { needs: ['a'] })]) } }))
  const ok = make([rule('rg-devis', D()), PROC0[0], ...t.ask, I('o', 'objectif', { start: now, end: '2027-03-01', goal: { metric: 'libre', target: 10, base: 0, log: [[now, 2.5]] } }), I('v', 'revue', { state: 'faite', picks: ['a'] })]); assert.ok(ok); assert.equal((ok!.rows.find(r => r[1].id === 'b')![1] as any).wait, undefined)
  for (const ch of [{ c: 'projects', id: 'bat', part: { url: 'x' } }, { c: 'money', item: { id: 'm' } }, { c: 'tasks', item: { id: 'x', title: { a: 1 }, done: false } }]) { const b = make([I('p', 'avis', { state: 'attente', todo: [{ t: 'x', ch: [ch] }] })])!; assert.deepEqual(b.lost, ['p : todo']); assert.equal((b.rows.find(r => r[1].id === 'p')![1] as any).todo, undefined) }
})
