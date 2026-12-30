import test from 'node:test'
import assert from 'node:assert/strict'
import { arm, factsFor, needsFor, propose, RULES0, tick, VERB, WHEN } from '../src/lib/regles.ts'
import { launch, PROC0 } from '../src/lib/enchaine.ts'
import { COLLS, type WhenKey } from '../src/types.ts'
const now = '2026-12-30', at = '2026-12-30T09:00:00.000Z', old = '2026-12-01T00:00:00.000Z', P = (id: string, kind: string) => ({ id, name: id, kind, status: 'actif', url: `https://${id}.fr`, links: [], createdAt: old })
const D = (x: object = {}): any => ({ ...Object.fromEntries(COLLS.map(c => [c, []])), projects: [P('shop', 'boutique'), P('amz', 'amazon'), P('app', 'app'), P('site', 'site'), P('bat', 'btp')], ...x }), I = (id: string, type: string, x = {}): any => ({ id, type, title: id, state: 'actif', createdAt: old, ...x })
const quote = (id: string, state: string, x = {}) => I(id, 'piece', { pk: 'devis', state, projectId: 'site', client: 'X', start: '2026-12-10', lines: [{ t: 'a', q: 1, u: 'u', p: 100000, v: 20 }], ...x }), S = (id: string, projectId: string, x: object): any => ({ id, projectId, at, ...x })
/** Une situation réelle pour chaque déclencheur, puis la même une fois réglée */
const CASE: Record<WhenKey, [object, object]> = {
  devis: [{ items: [quote('q', 'accepte')] }, { items: [quote('q', 'refuse')] }],
  retard: [{ money: [{ id: 'f', kind: 'income', open: true, label: 'F1', who: 'C', amount: 10000, date: '2026-11-01', due: '2026-12-01', repeat: 'none', projectId: 'site', createdAt: old }] }, { money: [] }],
  panne: [{ checks: [{ id: 'site', url: 'https://site.fr', ok: false, error: '502', checkedAt: at }] }, { checks: [{ id: 'site', url: 'https://site.fr', ok: true, checkedAt: at }] }],
  stock: [{ items: [I('p', 'produit', { projectId: 'shop', state: 'vente', stock: 1, low: 5 })] }, { items: [I('p', 'produit', { projectId: 'shop', state: 'vente', stock: 50, low: 5 })] }],
  litige: [{ sync: [S('s', 'shop', { sales: { live: true, d30: 1, prev30: 1, disputes: [{ id: 'dp', amount: 2990, due: '2027-01-05' }] } })] }, { sync: [S('s', 'shop', { sales: { live: true, d30: 1, prev30: 1, disputes: [] } })] }],
  chantier: [{ items: [I('c', 'chantier', { projectId: 'bat', state: 'clos' })] }, { items: [I('c', 'chantier', { projectId: 'bat', state: 'encours' })] }],
  tache: [{ tasks: [{ id: 't', title: 'Rappeler', projectId: 'site', due: '2026-12-01', done: false, createdAt: old }] }, { tasks: [{ id: 't', title: 'Rappeler', projectId: 'site', due: '2026-12-01', done: true, createdAt: old }] }],
  echeance: [{ deadlines: [{ id: 'e', title: 'TVA', projectId: 'site', date: '2027-01-04', category: 'x', repeat: 'none', done: false, createdAt: old }] }, { deadlines: [] }],
  objectif: [{ items: [I('o', 'objectif', { projectId: 'shop', start: '2026-12-01', end: '2027-01-10', goal: { metric: 'revenus', target: 1000000, base: 0 } })] }, { items: [] }],
  ventes: [{ sync: [S('s', 'shop', { sales: { live: true, d30: 1000, prev30: 100000, disputes: [] } })] }, { sync: [S('s', 'shop', { sales: { live: true, d30: 100000, prev30: 100000, disputes: [] } })] }],
  reassort: [{ items: [I('a', 'offre', { projectId: 'amz', state: 'vente', stock: 0, sold: 30, price: 2000 })] }, { items: [I('a', 'offre', { projectId: 'amz', state: 'vente', stock: 900, sold: 30, price: 2000 })] }],
  silence: [{ items: [I('n', 'reseau', { projectId: 'site', last: '2026-12-01' })] }, { items: [I('n', 'reseau', { projectId: 'site', last: now })] }],
  expire: [{ checks: [{ id: 'site', url: 'https://site.fr', ok: true, checkedAt: at, domainExpires: '2027-01-20T00:00:00Z' }] }, { checks: [{ id: 'site', url: 'https://site.fr', ok: true, checkedAt: at, domainExpires: '2028-01-20T00:00:00Z' }] }],
  grave: [{ items: [I('b', 'bug', { projectId: 'app', state: 'ouvert', level: 'haut' })] }, { items: [I('b', 'bug', { projectId: 'app', state: 'corrige', level: 'haut' })] }],
  tests: [{ sync: [S('g', 'app', { github: { commits: [], run: { name: 'T', status: 'completed', result: 'failure', at, url: '', branch: 'main' } } })] }, { sync: [S('g', 'app', { github: { commits: [], run: { name: 'T', status: 'completed', result: 'success', at, url: '', branch: 'main' } } })] }],
  plainte: [{ items: [I('r', 'retour', { projectId: 'shop', state: 'ouvert', stars: 1, client: 'Zoé' })] }, { items: [I('r', 'retour', { projectId: 'shop', state: 'clos', stars: 1 })] }],
  chute: [{ sync: [S('w', 'site', { words: { up: [], down: [{ k: 'https://site.fr/a', clicks: 3, was: 40, why: 'Recule' }] } })] }, { sync: [S('w', 'site', { words: { up: [], down: [] } })] }],
  muet: [{ items: [quote('q', 'envoye')] }, { items: [quote('q', 'accepte')] }],
  papier: [{ docs: [{ id: 'k', title: 'Kbis', projectId: 'site', category: 'x', url: '', expires: '2027-01-10', createdAt: old }] }, { docs: [{ id: 'k', title: 'Kbis', projectId: 'site', category: 'x', url: '', expires: '2027-12-10', createdAt: old }] }],
  base: [{ sync: [S('db', 'site', { base: { kind: 'supabase', ref: 'r', name: 'site', tables: [{ n: 'clients', r: 3, open: true }], total: 3, log: [] } })] }, { sync: [S('db', 'site', { base: { kind: 'supabase', ref: 'r', name: 'site', tables: [{ n: 'clients', r: 3 }], total: 3, log: [] } })] }],
}
const mix = (d: any, items: any[]) => ({ ...d, items: [...d.items, ...items] })
test('chaque déclencheur a une règle prête, et chaque action produit quelque chose', () => {
  for (const w of Object.keys(WHEN) as WhenKey[]) {
    assert.ok(RULES0.some(r => r.rule!.when === w), `règle prête : ${w}`); assert.ok(VERB[w], w); const d = D(CASE[w][0])
    for (const a of WHEN[w].can) { const r = { ...arm(I('r', 'regle', { rule: { when: w, then: [{ do: a, ...(a === 'procedure' && { proc: 'pr-mois' }) }], mode: 'valider', since: '' } }), D(), now, old) }, t = tick(mix(d, [r]), now, at); assert.equal(t.ask.length, 1, `${w} → ${a}`); const x = t.ask[0]; assert.ok(x.todo?.length || x.bill || x.from === 'sonner', `${w} → ${a} vide`); assert.ok(x.why && x.title, w); for (const s of x.todo ?? []) for (const c of s.ch) if ('item' in c && c.c === 'tasks') { assert.ok(c.item.due >= now, `${w} date passée`); assert.doesNotMatch(c.item.title, /undefined|null/) } }
  }
})
test('chaque règle prête : propose une fois, puis se retire quand c’est réglé', () => {
  for (const r0 of RULES0) { const w = r0.rule!.when, kind = r0.kinds?.[0], fit = (x: any) => JSON.parse(JSON.stringify(x), (k, v) => k === 'projectId' && r0.kinds && !r0.kinds.includes(D().projects.find((p: any) => p.id === v)?.kind) ? { boutique: 'shop', amazon: 'amz', app: 'app', site: 'site', btp: 'bat', autre: undefined }[kind as string] : v)
    const r = arm(r0, D(), now, old), d = mix(D(fit(CASE[w][0])), [r]), t = tick(d, now, at), made = [...t.ask, ...t.auto]; assert.equal(made.length, 1, r0.id); assert.equal(needsFor(w, d), null, r0.id)
    const d2 = mix(d, made), again = tick(d2, now, at); assert.equal(again.ask.length + again.auto.length, 0, `${r0.id} deux fois`)
    if (!WHEN[w].past && t.ask.length) { const ok = D(fit(CASE[w][1])); assert.deepEqual(tick(mix(ok, [r, ...made]), now, at).drop, [made[0].id], `${r0.id} réglé`); assert.deepEqual(tick(mix(ok, [{ ...r, state: 'pause' }, ...made]), now, at).drop, [made[0].id], `${r0.id} en pause`) }
  }
})
test('dates : jamais après l’échéance, avec de la marge, un jour ouvré', () => {
  const r = arm(RULES0.find(r => r.id === 'rg-litige')!, D(), now, old), due = (date?: string) => (propose(r, { key: 'k', title: 'x', why: 'y', projectId: 'shop', date }, D(), now, at)!.todo![0].ch[0] as any).item.due
  assert.equal(due(now), now); assert.equal(due('2026-12-20'), now); assert.equal(due('2027-01-08'), '2027-01-06'); assert.equal(due('2027-01-28'), '2027-01-21'); assert.equal(due('2027-01-02'), '2026-12-31'); assert.equal(due(), '2026-12-31')
})
test('relance envoyée : close comme acceptée ; panne sans relevé : une seule alerte par jour', () => {
  const m = (CASE.retard[0] as any).money[0], r = arm(RULES0.find(r => r.id === 'rg-retard')!, D(), now, old), a = tick(D({ money: [m], items: [r] }), now, at).ask[0], t = tick(D({ money: [{ ...m, chased: now }], items: [r, a] }), now, at); assert.deepEqual(t.drop, []); assert.equal((t.tidy[0] as any).part.state, 'accepte')
  const p = arm(RULES0.find(r => r.id === 'rg-panne')!, D(), now, old), c = (h: string) => D({ checks: [{ id: 'site', url: 'https://site.fr', ok: false, error: 'x', checkedAt: `2026-12-30T${h}:00:00.000Z` }] }), x = tick(mix(c('09'), [p]), now, at).auto; assert.equal(x.length, 1); const y = tick(mix(c('13'), [p, ...x]), now, at); assert.equal(y.auto.length, 0)
})
test('domaine déjà expiré : encore signalé ; bug de panne : pas compté deux fois ; procédure en cours : pas relancée', () => {
  const e = arm(RULES0.find(r => r.id === 'rg-expire')!, D(), now, old); assert.match(factsFor(e, D({ checks: [{ id: 'site', url: 'https://site.fr', ok: true, checkedAt: at, domainExpires: '2026-12-25T00:00:00Z' }] }), now)[0].why, /Expiré/)
  const g = arm(RULES0.find(r => r.id === 'rg-grave')!, D(), now, old); assert.equal(factsFor(g, D({ items: [I('b', 'bug', { projectId: 'app', state: 'ouvert', level: 'haut', from: 'vue-dn' })] }), now).length, 0)
  const s = arm(RULES0.find(r => r.id === 'rg-reassort')!, D(), now, old), d = D({ items: (CASE.reassort[0] as any).items }), run = launch(PROC0.find(p => p.id === 'pr-achat')!, { date: now, now, run: 'z', at, name: 'a', projectId: 'amz' }); assert.equal(tick(mix({ ...d, tasks: run }, [s]), now, at).ask.length, 0)
})
test('procédures : une étape n’est jamais prévue avant celle qu’elle attend', () => {
  for (const p of PROC0) for (const date of ['2027-01-15', '2027-05-03', '2027-07-14', '2026-12-30', '2027-02-27']) { const l = launch(p, { date, now, run: 'r', at }), by = new Map(l.map(t => [t.id, t])); for (const t of l) for (const n of t.needs ?? []) assert.ok(by.get(n)!.due! <= t.due!, `${p.id} ${date} ${t.title}`) }
})
