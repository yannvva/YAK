import test from 'node:test'
import assert from 'node:assert/strict'
import * as L from '../src/lib/logic.ts'
import * as AN from '../src/lib/answer.ts'
import { inert, oneLine, redact } from '../src/lib/clean.ts'
import { snoozeTo, unique } from '../src/lib/alerts.ts'
import { runAgent } from '../src/lib/agents.ts'
import { COLLS } from '../src/types.ts'
import * as MT from '../src/lib/triage.ts'
import * as SO from '../src/lib/social.ts'
import * as TK from '../src/lib/tasks.ts'
import * as V from '../src/lib/vault.ts'
import { readRdap, rootDomain } from '../commun/check.js'

test('mois courts et répétitions', () => {
  assert.equal(L.addMonths('2027-01-31', 1), '2027-02-28')
  assert.deepEqual(L.occurrences({ date: '2026-10-31', repeat: 'monthly' }, '2026-12-01', '2027-03-31'), ['2026-12-31', '2027-01-31', '2027-02-28', '2027-03-31'])
  assert.deepEqual(L.occurrences({ date: '2026-10-10', repeat: 'monthly', end: '2026-12-01' }, '2026-10-01', '2027-03-31'), ['2026-10-10', '2026-11-10'])
  assert.deepEqual(L.occurrences({ date: '2027-05-01', repeat: 'yearly' }, '2026-01-01', '2026-12-31'), [])
  assert.equal(L.nextDate('2026-01-31', 'monthly'), '2026-02-28'); assert.equal(L.nextDate('2026-02-28', 'monthly', '2026-01-31'), '2026-03-31'); assert.equal(L.nextDate('2026-10-18', 'monthly', '2026-01-18'), '2026-11-18')
  assert.deepEqual(L.monthRange('2026-12'), ['2026-12-01', '2026-12-31'])
  assert.equal(L.daysBetween('2027-03-27', '2027-03-29'), 2)
})
test('montants et totaux', () => {
  assert.equal(L.parseAmount('1 234,56 €'), 123456); assert.equal(L.parseAmount('abc'), null); assert.equal(L.parseAmount('-3'), null)
  const m = [{ id: 'a', label: '', kind: 'income', amount: 10000, date: '2026-12-05', repeat: 'none', projectId: 'x', createdAt: '' }, { id: 'b', label: '', kind: 'expense', amount: 1200, date: '2026-01-05', repeat: 'yearly', createdAt: '' }, { id: 'c', label: '', kind: 'expense', amount: 500, date: '2026-01-05', repeat: 'monthly', projectId: 'x', createdAt: '' }] as any
  assert.deepEqual(L.totals(m, '2026-12-01', '2026-12-31'), { income: 10000, expense: 500, net: 9500 })
  assert.equal(L.monthlyCost(m, '2026-12-28'), 600)
})
test('adresses web', () => {
  assert.equal(L.safeUrl('plele.fr'), 'https://plele.fr/'); assert.equal(L.safeUrl('javascript:alert(1)'), undefined); assert.equal(L.safeUrl('data:text/html,x'), undefined); assert.equal(L.safeUrl('bonjour'), undefined)
  const r = L.parseSites('plele.fr\nhttps://www.Plele.fr/x\nrytu.fr, DCR, dcr, a:b/', [])
  assert.deepEqual(r.ok.map(x => x.name), ['Plele', 'Rytu', 'DCR']); assert.deepEqual(r.bad, ['a:b/'])
})
test('coffre : ouverture, mauvais mot de passe, changement, fiche déplacée', async () => {
  const { meta, key } = await V.createVault('phrase maître une'), c = { login: 'moi', password: 'é🔑"x', url: '', note: '' }
  const s = { id: 'a', label: 'x', createdAt: '', ...await V.seal(key, 'a', c) }
  assert.ok(!JSON.stringify(s).includes('moi'))
  assert.deepEqual(await V.unseal(await V.openVault('phrase maître une', meta), s), c)
  await assert.rejects(V.openVault('phrase maître deux', meta))
  const m2 = await V.changeMaster('phrase maître une', 'nouvelle phrase', meta)
  assert.deepEqual(await V.unseal(await V.openVault('nouvelle phrase', m2), s), c)
  await assert.rejects(V.openVault('phrase maître une', m2)); await assert.rejects(V.unseal(key, { ...s, id: 'b' }))
  const g = V.generate(); assert.equal(g.length, 20); assert.match(g, /[a-z]/); assert.match(g, /[A-Z]/); assert.match(g, /\d/)
})
test('domaine', () => { assert.equal(rootDomain('www.bearpop.fr'), 'bearpop.fr'); assert.equal(rootDomain('a.b.co.uk'), 'b.co.uk'); assert.equal(readRdap({ events: [{ eventAction: 'expiration', eventDate: '2027-01-01' }] }), '2027-01-01') })

import * as G from '../src/lib/github.ts'
import { writeFileSync } from 'node:fs'
test('dépôt : formes acceptées', () => {
  for (const s of ['moi/site', 'https://github.com/moi/site', 'https://github.com/moi/site.git', 'git@github.com:moi/site.git', 'https://github.com/moi/site/tree/main']) assert.equal(G.parseRepo(s), 'moi/site', s)
  for (const s of ['moi', '../etc', 'https://gitlab.com/moi/site', 'moi/..', '']) assert.equal(G.parseRepo(s), undefined, s)
})
test('lecture GitHub simulée', async () => {
  const now = Date.parse('2026-12-28T12:00:00Z'), calls: any[] = []
  const f = (over: Record<string, any> = {}) => (async (u: string, o: any) => { calls.push([u, o.method, o.headers.authorization]); const p = new URL(u).pathname.replace('/repos/a/b', ''); const m: Record<string, any> = { '': { full_name: 'a/b', html_url: 'https://github.com/a/b', private: true, default_branch: 'main', language: 'TypeScript', pushed_at: '2026-12-28T10:00:00Z', has_issues: true }, '/commits': [{ sha: 'abcdef1234', html_url: 'https://x', commit: { message: 'Titre\n\ncorps', author: { name: 'Y' }, committer: { date: '2026-12-28T10:00:00Z' } }, author: null }], '/pulls': [], '/issues': [{ number: 1, title: 'bug', created_at: '', html_url: 'https://x' }, { number: 2, title: 'pr', pull_request: {}, created_at: '', html_url: 'https://x' }], '/branches': [{ name: 'main' }], '/actions/runs': 403, '/releases/latest': 404, '/deployments': [{ id: 9, environment: 'prod', created_at: '2026-12-28T10:00:00Z' }], '/deployments/9/statuses': [{ state: 'success', created_at: '2026-12-28T10:01:00Z' }], ...over }; const v = m[p]; return typeof v === 'number' ? new Response('{}', { status: v, headers: v === 429 ? { 'x-ratelimit-remaining': '0', 'x-ratelimit-reset': '1' } : {} }) : new Response(JSON.stringify(v)) }) as any
  const r = await G.readRepo('a/b', 'tok', f(), now)
  assert.equal(r.commits[0].msg, 'Titre'); assert.equal(r.commits[0].by, 'Y'); assert.equal(r.weeks.at(-1), 1); assert.equal(r.issues!.length, 1); assert.equal(r.run, null); assert.equal(r.release, null); assert.equal(r.deploy!.state, 'success')
  assert.ok(calls.every(c => c[0].startsWith('https://api.github.com/') && !c[1] && c[2] === 'Bearer tok'))
  assert.equal((await G.readRepo('a/b', 'tok', f({ '/commits': 409, '/pulls': 403 }), now)).pulls, null)
  await assert.rejects(G.readRepo('a/b', 'tok', f({ '': 401 }), now), /jeton/); await assert.rejects(G.readRepo('a/b', undefined, f({ '': 404 }), now), /introuvable/); await assert.rejects(G.readRepo('a/b', undefined, f({ '': 429 }), now), /Limite/)
})
test('mesure PageSpeed simulée', async () => {
  let url = ''
  const s = await G.measure('https://a.fr/', 'K', (async (u: string) => { url = u; return new Response(JSON.stringify({ lighthouseResult: { categories: { performance: { score: .68 }, accessibility: { score: .9 }, 'best-practices': { score: 1 }, seo: { score: .5 } } } })) }) as any)
  assert.deepEqual([s.performance, s.accessibility, s.practices, s.seo], [68, 90, 100, 50]); assert.equal(new URL(url).searchParams.getAll('category').length, 4)
})
test('adresses de connexion et clé SSH', async () => {
  assert.equal(V.dbUrl({ engine: 'mysql', host: 'h', login: 'u', password: 'p@/x', dbname: 'b' }), 'mysql://u:p%40%2Fx@h:3306/b')
  assert.equal(V.sshCommand({ host: 'h.fr', login: 'u', port: '2222' }), 'ssh u@h.fr -p 2222'); assert.equal(V.sshCommand({ host: 'h; rm -rf /' }), ''); assert.equal(V.sshCommand({ host: '-oProxyCommand=x' }), '')
  const k = await V.sshPair('yv-pro'); assert.match(k.publicKey, /^ssh-ed25519 AAAA\S+ yv-pro$/)
  if (process.env.CLE) { writeFileSync(process.env.CLE, k.privateKey); writeFileSync(process.env.CLE + '.pub', k.publicKey) }
})
test('rappels de clés et de sauvegardes', () => {
  const d = { docs: [], follows: [], deadlines: [], tasks: [], money: [], checks: [], sync: [], projects: [], companies: [], items: [{ id: 'b', type: 'base', title: 'B', state: 'ligne', backup: '2026-12-01', every: 7, createdAt: '2026-01-01' }], secrets: [{ id: 's', label: 'S', expires: '2027-01-05', iv: '', ct: '', createdAt: '' }] } as any
  assert.deepEqual(L.events(d, '2026-12-28', '2027-01-31').map(e => [e.kind, e.date]), [['backup', '2026-12-08'], ['secret', '2027-01-05']])
  assert.equal(L.ago('2026-12-28T10:00:00Z', Date.parse('2026-12-28T12:10:00Z')), 'il y a 2 h')
})

import * as S from '../src/lib/services.ts'
test('Supabase, Drive et raccourcis', async () => {
  const ref = 'abcdefghijklmnopqrst', jwt = (role: string) => 'x.' + Buffer.from(JSON.stringify({ role })).toString('base64url') + '.y'
  for (const s of [ref, `https://${ref}.supabase.co`, `https://supabase.com/dashboard/project/${ref}/editor`]) assert.equal(S.supabaseRef(s), ref)
  assert.equal(S.supabaseRef('https://evil.com/' + ref), undefined); assert.equal(S.supabaseRef(ref + '.evil.com'), undefined)
  assert.ok(S.publicSupabaseKey('sb_publishable_a')); assert.ok(S.publicSupabaseKey(jwt('anon'))); assert.ok(!S.publicSupabaseKey('sb_secret_a')); assert.ok(!S.publicSupabaseKey(jwt('service_role')))
  assert.equal(S.driveId('https://drive.google.com/drive/u/0/folders/1AbC_def-ghiJKL?usp=x'), '1AbC_def-ghiJKL'); assert.equal(S.driveId("x' or '1'='1"), undefined)
  assert.equal((await S.supabaseHealth(ref, 'k', (async () => new Response('{"version":"v2"}')) as any)).version, 'v2'); await assert.rejects(S.supabaseHealth(ref, 'k', (async () => { throw 1 }) as any), /pause/)
  assert.deepEqual(S.launches({ url: 'a.fr', repo: 'm/s', supabase: ref, drive: '1AbC_def-ghiJKLmnopqrstuvwxyz', links: [{ label: 'x', url: 'javascript:1' }] } as any).map(l => l.label), ['Site', 'Supabase', 'GitHub', 'Éditeur de code', 'Google Drive'])
  assert.equal(S.vscodeFolder('C:\\Users\\moi\\mon site'), 'vscode://file/C:/Users/moi/mon%20site'); assert.equal(S.vscodeFolder('javascript:x'), undefined)
})

import * as ST from '../src/lib/stripe.ts'
import * as C from '../src/lib/company.ts'
import * as A0 from '../src/lib/alerts.ts'
// L'application crée un nouvel objet à chaque changement ; les tests modifient le leur, d'où cette copie
const A = { ...A0, alerts: ((d, n) => A0.alerts({ ...d }, n)) as typeof A0.alerts }
import { brief } from '../src/lib/brief.ts'
test('Stripe simulé : pages, remboursements, devises, litiges', async () => {
  const now = new Date(2026, 11, 28, 12).getTime(), c = (id: string, days: number, amount: number, x = {}) => ({ id, created: Math.floor((now - days * 864e5) / 1000), amount, amount_refunded: 0, currency: 'eur', status: 'succeeded', captured: true, description: 'Commande a@b.fr 1', ...x }), urls: string[] = []
  const f = (async (u: string, o: any) => { urls.push(u); assert.equal(o.headers.authorization, 'Bearer rk_live_x'); assert.ok(!o.method); const p = new URL(u); const b = p.pathname.endsWith('/charges') ? p.searchParams.get('starting_after') ? { data: [c('d', 40, 5000), c('e', 2, 900, { currency: 'usd' })], has_more: false } : { data: [c('a', 0, 3000), c('b', 5, 2000, { amount_refunded: 500 }), c('f', 1, 9999, { status: 'failed' })], has_more: true } : p.pathname.endsWith('/disputes') ? { data: [{ id: 'dp', amount: 2000, currency: 'eur', reason: 'general', status: 'needs_response', evidence_details: { due_by: 1800000000 } }, { status: 'won' }] } : p.pathname.endsWith('/balance') ? { available: [{ amount: 700, currency: 'eur' }], pending: [] } : null; return b ? new Response(JSON.stringify(b)) : new Response('{}', { status: 403 }) }) as any
  const s = await ST.readSales('rk_live_x', f, now)
  assert.deepEqual([s.today, s.d30, s.n30, s.prev30, s.refunds30, s.failed30, s.disputes.length, s.available, s.subs, s.others, s.days.length, s.months['2026-12'], s.months['2026-11']], [3000, 4500, 2, 5000, 500, 1, 1, 700, null, true, 30, 4500, 5000])
  assert.ok(urls.some(u => u.includes('starting_after=f'))); assert.ok(!JSON.stringify(s).includes('a@b.fr')); assert.ok(!ST.isReadKey('sk_live_123456789')); assert.ok(ST.isReadKey('rk_live_123456789'))
  assert.equal(ST.cash(500, 'jpy').replace(/\D/g, ''), '500')
})
test('société : clés SIREN, TVA et annuaire', async () => {
  assert.ok(C.luhn('732829320')); assert.ok(C.luhn('73282932000074')); assert.ok(!C.luhn('732829321')); assert.equal(C.vat('404833048'), 'FR83404833048')
  const [x] = await C.findCompany('abc', (async () => new Response(JSON.stringify({ results: [{ siren: '732829320', nom_complet: 'X', nature_juridique: '5710', etat_administratif: 'A', siege: { siret: '73282932000074', adresse: 'ici' }, dirigeants: [{ nom: 'N', prenoms: 'P Q' }] }] }))) as any)
  assert.equal(x.legal, 'SAS'); assert.equal(x.manager, 'P N'); assert.equal(x.closed, undefined)
})
test('alertes et résumé sans secret', () => {
  const p = { id: 'p', name: 'P', status: 'actif', color: '', createdAt: '', kind: 'boutique', companyId: 'c', url: 'https://a.fr' }
  const d = { projects: [p], tasks: [{ id: 't', title: 'T', projectId: 'p', due: '2026-12-01', done: false, createdAt: '' }], deadlines: [], money: [], docs: [], contacts: [{ id: 'x', name: 'Léa', email: 'lea@secret.fr', phone: '0600000000', projectId: 'p' }], companies: [{ id: 'c', name: 'Soc', kbisDate: '2026-10-05', createdAt: '' }], mailboxes: [], items: [{ id: 'i', type: 'produit', projectId: 'p', title: 'Kit', state: 'vente', stock: 0, low: 2, createdAt: '' }], notes: [], journal: [], secrets: [{ id: 's', label: 'Hébergeur', projectId: 'p', iv: 'IVX', ct: 'CTX', createdAt: '' }], meta: [], follows: [], sync: [], checks: [{ id: 'p', ok: false, url: 'https://a.fr', error: 'Erreur 500', checkedAt: '' }] } as any
  const a = A.alerts(d, '2026-12-28'); assert.deepEqual(a.filter(x => x.level === 'urgent').map(x => x.page).sort(), ['produits', 'site', 'taches']); assert.ok(a.some(x => x.text.includes('Kbis') && x.date === '2027-01-05' && x.level === 'soon'))
  const b = brief(p as any, d, '2026-12-28'); assert.ok(b.includes('Hébergeur') && b.includes('Léa')); for (const s of ['CTX', 'IVX', 'lea@secret.fr', '0600000000']) assert.ok(!b.includes(s))
})
import * as AG from '../src/lib/agents.ts'
import { monthCsv } from '../src/lib/export.ts'
const vide = () => ({ follows: [], projects: [], tasks: [], deadlines: [], money: [], docs: [], contacts: [], companies: [], mailboxes: [], items: [], notes: [], journal: [], secrets: [], meta: [], sync: [], checks: [] }) as any
test('agents : priorités, baisse de ventes, demandes oubliées, reports', () => {
  const d = vide(), now = '2026-12-28'
  d.projects = [{ id: 'p', name: 'P', status: 'actif', color: '', createdAt: '' }]
  d.tasks = [{ id: 'a', title: 'Prioritaire sans date', high: true, done: false, projectId: 'p', createdAt: '' }, { id: 'b', title: 'Simple', done: false, createdAt: '' }]
  d.sync = [{ id: 'st-p', projectId: 'p', at: '2026-12-28T08:00:00Z', sales: { live: true, partial: false, currency: 'eur', d30: 5000, prev30: 10000, n30: 12, days: [1, 0, 0, 0, 0], refunds30: 0, failed30: 0, disputes: [{ id: 'x', amount: 2990, currency: 'eur', reason: 'general', due: '2027-01-03T00:00:00Z' }] } }, { id: 'gh-p', projectId: 'p', at: '', github: { repo: 'a/b', pushedAt: '2026-12-27T00:00:00Z', pulls: [{ n: 4, title: 'x', at: '2026-12-10T00:00:00Z' }] } }]
  const m = AG.runAgent('matin', d, now); assert.equal(m[0].title.startsWith('Litige'), true); assert.ok(m.some(f => f.key === 'ta')); assert.ok(!m.some(f => f.key === 'tb'))
  const v = AG.runAgent('ventes', d, now).map(f => f.key); assert.ok(v.includes('vbp') && v.includes('vqp') && v.includes('lix')); assert.ok(AG.runAgent('code', d, now).some(f => f.title.includes('#4')))
  assert.equal(L.events(d, now, '2027-01-31').filter(e => e.kind === 'litige').length, 1); assert.equal(A.alerts(d, now).filter(a => a.key === 'lix').length, 1)
  d.projects[0].snooze = { lix: '2027-01-04' }; assert.equal(A.alerts(d, now).filter(a => a.key === 'lix').length, 0); assert.equal(A.alerts(d, '2027-01-04').filter(a => a.key === 'lix').length, 1)
})
test('export comptable', () => {
  const d = vide(); d.companies = [{ id: 'c', name: 'Soc; A' }]; d.projects = [{ id: 'p', name: 'P', companyId: 'c' }]
  d.money = [{ id: '1', label: '=HYPERLINK("x")', kind: 'expense', amount: 1250, date: '2026-01-31', repeat: 'monthly', projectId: 'p' }, { id: '2', label: 'V', kind: 'income', amount: 9900, date: '2026-02-03', repeat: 'none' }]
  const x = monthCsv(d, '2026-02'); assert.equal(x.count, 2); const l = x.csv.split('\r\n'); assert.equal(l[1], '03/02/2026;;Sans projet;V;;;;99,00;;;;;'); assert.equal(l[2], `28/02/2026;"Soc; A";P;"'=HYPERLINK(""x"")";;;;;12,50;;;;`); assert.equal(monthCsv(d, '2026-02', 'c').count, 1)
})
test('Stripe : reprise depuis un mois ancien, sans mois lu à moitié', async () => {
  const now = new Date(2026, 11, 28, 12).getTime(), at = (m: number, d: number) => new Date(2026, m, d, 12).getTime() / 1000, c = (id: string, t: number) => ({ id, created: t, amount: 1000, amount_refunded: 0, currency: 'eur', status: 'succeeded', captured: true })
  const f = (async (u: string) => { const p = new URL(u), g = +(p.searchParams.get('created[gte]') ?? 0); return new Response(JSON.stringify(p.pathname.endsWith('/charges') ? { data: [c('a', at(11, 5)), c('b', at(9, 30)), c('c', at(8, 10))].filter(x => x.created >= g), has_more: false } : { data: [] })) }) as any
  assert.deepEqual(Object.keys((await ST.readSales('rk_live_x', f, now)).months), ['2026-12']); assert.deepEqual(Object.keys((await ST.readSales('rk_live_x', f, now, '2026-09')).months).sort(), ['2026-09', '2026-10', '2026-12'])
})

import { readBackup } from '../src/lib/backup.ts'
import { demoStore } from '../src/lib/demo.ts'
import { folder } from '../lanceur/lanceur.mjs'
test('sauvegarde : aller-retour et fichiers piégés', async () => {
  const st = demoStore(), data: any = {}; for (const c of ['projects', 'tasks', 'deadlines', 'money', 'docs', 'contacts', 'companies', 'mailboxes', 'items', 'notes', 'journal'] as const) st.subscribe(c, r => { data[c] = r }, () => {})
  const v = await V.createVault('phrase maître une'); data.meta = [v.meta]; data.secrets = [{ id: 's', label: 'x', createdAt: '2026-01-01', ...await V.seal(v.key, 's', { password: 'p' }) }]
  const ok = readBackup(JSON.stringify({ app: 'yak', data })); assert.ok(ok); assert.equal(ok!.secrets.length, 1); assert.ok(ok!.rows.length > 30)
  const bad = (x: object) => assert.equal(readBackup(JSON.stringify({ app: 'yv-pro', data: x })), null)
  bad({ projects: [{ id: 'x' }] }); bad({ projects: [{ id: 'x', name: 'a', status: 'constructor', color: '#112233' }] }); bad({ projects: [{ id: 'x', name: 'a', status: 'actif', color: 'url(x)' }] }); bad({ projects: [{ id: 'x', name: { a: 1 }, status: 'actif', color: '#112233' }] }); bad({ meta: [{ id: 'vault', salt: '', iter: 1, iv: '', ct: '' }] }); assert.deepEqual(readBackup(JSON.stringify({ app: 'yak', data: { tasks: [{ id: 'x', title: 't', done: false, note: {} }] } }))!.lost, ['t : note']); bad({ items: [{ id: 'x', type: 'base', title: 't', state: 'faux' }] })
})
test('lanceur Windows : chemins réseau refusés', () => { for (const p of ['//serveur/partage', '\\\\serveur\\partage', 'C://serveur', '/tmp']) assert.throws(() => folder(p, true), /chemin complet/) })
test('échéances répétées, alertes fantômes, complétude', () => {
  const d = vide(), now = '2026-12-28', p = { id: 'p', name: 'P', status: 'actif', color: '', createdAt: '', url: 'https://neuf.fr' } as any; d.projects = [p]
  d.deadlines = [{ id: 'd', title: 'TVA', date: '2027-01-18', repeat: 'monthly', done: false, projectId: 'p', category: '', createdAt: '' }]
  const e = L.events(d, now, '2027-03-31'); assert.deepEqual(e.map(x => [x.date, !!x.later]), [['2027-01-18', false], ['2027-02-18', true], ['2027-03-18', true]])
  d.checks = [{ id: 'p', ok: false, url: 'https://ancien.fr', checkedAt: '', domainExpires: '2026-12-29T00:00:00Z' }]; assert.ok(!A.alerts(d, now).some(a => a.key === 'dnp' || a.key === 'cp')); d.checks[0].url = 'https://neuf.fr/'; assert.ok(A.alerts(d, now).some(a => a.key === 'dnp')); p.status = 'pause'; assert.ok(!A.alerts(d, now).some(a => a.key === 'dnp')); p.status = 'actif'
  assert.equal(A.completeness({ ...p, url: undefined }, d), 0); d.companies = [{ id: 'c', name: 'C', kbisDate: '2026-10-01' }]; d.projects = [{ ...p, companyId: 'c' }, { ...p, id: 'q', companyId: 'c' }]; assert.equal(A.alerts(d, now).filter(a => a.text.includes('Kbis')).length, 2); assert.equal(L.events(d, now, '2027-01-31').filter(x => x.kind === 'kbis').length, 1)
  assert.equal(L.safeUrl('https://admin:mdp@site.fr'), undefined); assert.ok(!brief({ ...p, url: 'https://a.fr/x?api_key=SECRET' }, d, now).includes('SECRET'))
})

test('une alerte devenue tâche ne compte pas deux fois', () => { const d = vide(); d.projects = [{ id: 'p', name: 'P', status: 'actif', color: '', createdAt: '', url: 'https://a.fr' }]; d.checks = [{ id: 'p', ok: false, url: 'https://a.fr', checkedAt: '' }]; d.tasks = [{ id: 'z', title: 'x', from: 'dnp', due: '2026-12-28', done: false, projectId: 'p', createdAt: '' }]; assert.equal(A.alerts(d, '2026-12-28').filter(a => a.key === 'tz').length, 0); d.checks = []; assert.equal(A.alerts(d, '2026-12-28').filter(a => a.key === 'tz').length, 1) })

import { quickTask } from '../src/lib/quick.ts'
import { chaseText, dueOf, lateDays, openBills, sumOf } from '../src/lib/invoice.ts'
import { monthCsv as csvOf } from '../src/lib/export.ts'
const PJ = [{ id: 'dcr', name: 'DCR' }, { id: 'bear', name: 'BearPop' }, { id: 'beau', name: 'Beau Site' }] as any
test('saisie rapide : date, projet, priorité, répétition', () => {
  const q = (s: string) => quickTask(s, PJ, '2026-12-28')
  assert.deepEqual(q('Relancer Dupont demain #dcr !'), { title: 'Relancer Dupont', high: true, projectId: 'dcr', due: '2026-12-29' })
  assert.deepEqual(q('Appeler après-demain'), { title: 'Appeler', due: '2026-12-30' })
  assert.deepEqual(q('Payer la TVA le 15 janvier #bear'), { title: 'Payer la TVA', projectId: 'bear', due: '2027-01-15' })
  assert.deepEqual(q('Réunion lundi'), { title: 'Réunion', due: '2027-01-04' }); assert.equal(q('Réunion 31/02').title, 'Réunion 31/02')
  assert.deepEqual(q('Sauvegarde chaque semaine'), { title: 'Sauvegarde', repeat: 'weekly', due: '2026-12-28' }); assert.equal(q('Point tous les vendredis').due, '2027-01-01')
  assert.equal(q('Voir #bea').title, 'Voir #bea'); assert.equal(q('Écrire à Zoé 👍 dans 2 semaines').due, '2027-01-11'); assert.equal(q('Écrire à Zoé 👍 dans 2 semaines').title, 'Écrire à Zoé 👍')
  assert.equal(q('demain').title, 'demain'); assert.equal(q('Acheter 3/4 de tissu').title, 'Acheter 3/4 de tissu')
})
test('factures en attente : hors des totaux, alerte, relance, encaissement', () => {
  const d = vide(); d.projects = [{ id: 'p', name: 'P', status: 'actif', color: '', createdAt: '' }]
  const f = { id: 'f', label: 'Situation 3', kind: 'income', amount: 1840000, date: '2026-11-10', due: '2026-12-10', open: true, ref: 'F-31', repeat: 'none', projectId: 'p', createdAt: '' } as any; d.money = [f]
  assert.equal(L.totals(d.money, '2026-11-01', '2026-12-31').income, 0); assert.equal(csvOf(d, '2026-11').count, 0); assert.equal(sumOf(openBills(d, 'income')), 1840000); assert.equal(lateDays(f, '2026-12-28'), 18); assert.equal(dueOf({ ...f, due: undefined }), '2026-12-10')
  const al = () => A.alerts(d, '2026-12-28').filter(a => a.key === 'ff'); assert.equal(al()[0].level, 'urgent'); f.chased = '2026-12-25'; assert.equal(al().length, 0); f.chased = '2026-12-20'; assert.equal(al().length, 1)
  assert.match(chaseText(f, 'Moi', '2026-12-28').body, /F-31.*10\/12\/2026/s); assert.match(chaseText(f, 'Moi', '2027-02-01').subject, /Dernière/); const jamais = chaseText({ ...f, chased: undefined }, 'Moi', '2027-02-01'); assert.match(jamais.subject, /^Relance/); assert.doesNotMatch(jamais.body, /précédents messages/)
  d.money = [{ ...f, open: undefined, date: '2026-12-28' }]; assert.equal(L.totals(d.money, '2026-12-01', '2026-12-31').income, 1840000)
})
test('tâche répétée : toujours après aujourd’hui, le 31 est gardé', () => {
  const t = (x: object) => ({ id: 't', title: 't', done: false, createdAt: '', ...x }) as any
  assert.equal(L.nextTask(t({ repeat: 'weekly', due: '2026-12-01' }), '2026-12-28'), '2026-12-29'); assert.equal(L.nextTask(t({ repeat: 'daily', due: '2027-01-03' }), '2026-12-28'), '2027-01-04'); assert.equal(L.nextTask(t({ repeat: 'monthly', due: '2027-02-28', anchor: '2027-01-31' }), '2027-02-28'), '2027-03-31')
})

import * as AI from '../src/lib/ai.ts'
import * as CT from '../src/lib/context.ts'
import { AGENTS0, expertOf, SKILLS0 } from '../src/lib/presets.ts'
import * as AZ from '../src/lib/amazon.ts'
import { guess, plan, toDate, bullets } from '../src/lib/importer.ts'
import { payload } from '../src/lib/shared.ts'
import { readUrl, readSkill } from '../src/lib/library.ts'
import { autofill, insight, nextRef } from '../src/lib/fill.ts'
import { fromFacts } from '../src/lib/known.ts'
import * as H from '../src/lib/hub.ts'
import { checkCall } from '../commun/mail.js'
const full = () => { const d = vide() as any; for (const k of ['follows', 'library', 'ai', 'agents', 'memories', 'skills', 'chats', 'usage', 'shared', 'mailboxes', 'contacts', 'docs', 'notes', 'journal', 'secrets', 'companies', 'items', 'deadlines', 'money', 'tasks', 'sync', 'checks']) d[k] ??= []; return d }
const Q = { system: 'S', context: 'C', turns: [{ role: 'user' as const, content: 'q' }] }, J = (x: unknown, status = 200) => new Response(JSON.stringify(x), { status })
test('Claude : cache, format, coût et erreurs', async () => {
  let body: any
  const f = (async (_: string, o: any) => { body = JSON.parse(o.body); return J({ stop_reason: 'end_turn', content: [{ type: 'thinking' }, { type: 'text', text: '{"answer":"Oui","actions":[{"type":"task","title":"T","detail":"","project":"P","date":"demain"},{"type":"shell","title":"rm"}]}' }], usage: { input_tokens: 100, cache_read_input_tokens: 1000, cache_creation_input_tokens: 0, output_tokens: 50 } }) }) as any
  const r = await AI.askClaude('k', 'claude-sonnet-5-6', Q, f); assert.equal(r.answer, 'Oui'); assert.equal(r.acts.length, 1); assert.equal(r.acts[0].date, ''); assert.equal(r.use.input, 1100); assert.ok(Math.abs(r.use.cost! - (100 * 2 + 1000 * .1 + 50 * 10) / 1e6) < 1e-9); assert.equal(body.system.length, 1); assert.equal(body.messages[0].content[0].text, 'C'); assert.equal(body.messages[0].content[0].cache_control.type, 'ephemeral'); assert.equal(body.messages[0].content[1].text, 'q')
  await assert.rejects(AI.askClaude('k', 'x', Q, (async () => J({}, 401)) as any), /refusée/); await assert.rejects(AI.askClaude('k', 'x', Q, (async () => J({ stop_reason: 'max_tokens', content: [] })) as any), /trop longue/)
  assert.equal(AI.autoModel('Bonjour', 0, false), 'claude-haiku-5-5'); assert.equal(AI.autoModel('Rédige une relance', 0, false), 'claude-sonnet-5-6')
})
test('serveur IA : adresse, repli de format, réponse libre', async () => {
  assert.equal(AI.baseUrl('localhost:11434'), 'http://localhost:11434/v1'); assert.equal(AI.baseUrl('https://ia.moi.fr/v1/chat/completions'), 'https://ia.moi.fr/v1'); assert.equal(AI.baseUrl('https://a:b@x.fr'), undefined); assert.equal(AI.baseUrl('https://ia.moi.fr/ui/api-keys/'), 'https://ia.moi.fr/v1'); assert.equal(AI.baseUrl('https://ia.moi.fr/ui/?page=api-keys'), 'https://ia.moi.fr/v1')
  const seen: any[] = [], s = { id: 's', name: 'S', url: 'http://localhost:1/v1', model: 'm', createdAt: '' }; let kept = ''
  const w = (async (_u: string, i: any) => { seen.push(i.body.response_format?.type); return i.body.response_format?.type === 'json_schema' ? { status: 400, json: {} } : { status: 200, json: { choices: [{ message: { content: '<think>hum</think>Voici : {"answer":"ok","actions":[]}' } }], usage: { prompt_tokens: 7, completion_tokens: 3 } } } }) as any
  const r = await AI.askServer(s, undefined, 'm', Q, w, m => { kept = m }); assert.deepEqual(seen, ['json_schema', 'json_object']); assert.equal(kept, 'object'); assert.equal(r.answer, 'ok'); assert.equal(r.use.cost, null)
  assert.equal(AI.readAnswer('Bonjour, voici').answer, 'Bonjour, voici'); await assert.rejects(AI.askServer(s, undefined, 'm', Q, (async () => ({ status: 401, json: {} })) as any), /refusée/)
})
test('contexte : budget tenu, projet cité, souvenirs et savoir-faire utiles', () => {
  const d = full(); d.projects = ['BearPop', 'DCR'].map(n => ({ id: n, name: n, status: 'actif', color: '', createdAt: '' })); d.tasks = Array.from({ length: 200 }, (_, i) => ({ id: 't' + i, title: `Tâche numéro ${i} avec un titre assez long`, projectId: 'DCR', done: false, createdAt: '' }))
  const ag = { ...AGENTS0[0], budget: 1000 }, c = CT.fiches(ag, d, 'Où en est DCR ?', '2026-12-28'); assert.deepEqual(c.projects, ['DCR']); assert.ok(c.tokens < 1200, String(c.tokens)); assert.ok(c.text.includes('lignes non lues')); assert.equal(CT.fiches(ag, d, 'Où en est DCR ?', '2026-12-28').text, c.text)
  d.memories = [{ id: 'a', text: 'Vouvoyer les clients', kind: 'regle', createdAt: '' }, { id: 'b', text: 'Livraison par Chronopost pour BearPop', kind: 'fait', projectId: 'BearPop', createdAt: '' }, { id: 'c', text: 'Signer L’équipe', kind: 'fait', pin: true, createdAt: '' }]
  assert.deepEqual(CT.recall(ag, d.memories, 'quelle livraison choisir', ['BearPop']).map(m => m.id), ['a', 'b', 'c'].filter(x => x !== 'z')); assert.ok(!CT.recall(ag, d.memories, 'livraison', ['DCR']).some(m => m.id === 'b'))
  assert.equal(CT.pickSkills({ ...ag, skills: undefined }, SKILLS0, 'Rédige le mémoire technique du lot 2')[0].id, 's-memoire'); assert.equal(CT.pickSkills(ag, SKILLS0, 'bonjour').length, 0)
})
test('expert : cherche dans son dossier seulement, sans donnée privée', () => {
  const d = full(); d.projects = [{ id: 'a', name: 'A', status: 'actif', color: '', createdAt: '' }, { id: 'b', name: 'B', status: 'actif', color: '', createdAt: '' }]; d.notes = [{ id: 'n', projectId: 'a', title: 'Peinture', body: 'La peinture acrylique vient de Lyon.', updatedAt: '', createdAt: '' }, { id: 'm', projectId: 'b', title: 'Peinture', body: 'SECRET de B', updatedAt: '', createdAt: '' }]; d.contacts = [{ id: 'c', projectId: 'a', name: 'Fournisseur peinture', email: 'prive@x.fr', phone: '0600000000', createdAt: '' }]
  const l = CT.lookup(d.projects[0], d, 'D’où vient la peinture ?'), t = CT.foundText(l); assert.ok(t.includes('Lyon')); assert.ok(!t.includes('SECRET') && !t.includes('prive@') && !t.includes('0600')); assert.deepEqual(expertOf(d.projects[0], d).projects, ['a'])
})
test('Amazon : gain net, réassort, rapport et rapprochement', () => {
  const i = { id: '1', type: 'offre', state: 'vente', title: 'X', price: 2400, cost: 500, ship: 100, fee: 400, rate: 15, vat: 20, stock: 30, way: 0, sold: 60, lead: 30, createdAt: '' } as any
  assert.deepEqual([AZ.unit(i)!.net, AZ.cover(i).days, AZ.reorder(i)], [640, 15, 90]); assert.equal(AZ.unit({ ...i, vat: 0 })!.net, 1040); assert.ok(AZ.flags({ ...i, stock: 0 }).some(f => f.key === 'ar')); assert.equal(AZ.reorder({ ...i, way: 100 }), 0)
  const r = AZ.readReport('"ASIN (enfant)";"Titre";"Unités commandées";"Pourcentage de l’offre en vedette (Buy Box)"\n"B0ABCDEF12";"Truc; chose";"1\u00a0234";"97,5 %"\n')!; assert.deepEqual(r.lines[0], { asin: 'B0ABCDEF12', sku: undefined, title: 'Truc; chose', sold: 1234, box: 98 }); assert.equal(AZ.merge(r.lines, [{ ...i, asin: 'B0ABCDEF12' }])[0].old?.id, '1'); assert.equal(AZ.readReport('a,b\n1,2'), null)
  assert.equal(AZ.asinOf('https://www.amazon.fr/Truc/dp/B0ABCDEF12?th=1'), 'B0ABCDEF12'); assert.deepEqual(['1 234,56 €', '€1,234.56', '12', '1.234', ''].map(AZ.num), [1234.56, 1234.56, 12, 1234, undefined])
})
test('import : colonnes, mise à jour, cases vides, totaux', () => {
  const d = full(), p = { id: 'p', name: 'P', status: 'actif', color: '', createdAt: '' } as any; d.items = [{ id: 'k', type: 'produit', projectId: 'p', title: 'Kit brun', price: 2990, stock: 4, state: 'vente', createdAt: '' }]
  const rows = [['Catalogue 2026', '', ''], ['Produit', 'Prix de vente', 'Stock'], ['Kit brun', '29,90', '12'], ['Kit bleu', '31,50 €', ''], ['Total', '', '12']], g = guess(rows, 'Produits')!; assert.equal(g.target, 'produit'); assert.equal(g.head, 1)
  const c = plan(rows, g, p, d, '2026-12-28'); assert.deepEqual(c.map(x => [x.title, x.fresh, x.part]), [['Kit brun', false, { stock: 12 }], ['Kit bleu', true, { title: 'Kit bleu', price: 3150 }]])
  const f = [['Date', 'Libellé', 'Débit', 'Crédit'], ['03/02/2026', 'Loyer', '800,00', ''], ['05/02/2026', 'Client', '', '1 200,00']], h = guess(f, 'Relevé')!; assert.equal(h.target, 'money'); assert.deepEqual(plan(f, h, p, d, '2026-12-28').map(x => [x.part.kind, x.part.amount, x.part.date]), [['expense', 80000, '2026-02-03'], ['income', 120000, '2026-02-05']])
  assert.deepEqual([toDate('31/12/26'), toDate('46000'), toDate('32/01/2026')], ['2026-12-31', '2025-12-09', undefined]); assert.deepEqual(bullets('- Appeler le client\ntexte\n2) Payer la facture'), ['Appeler le client', 'Payer la facture'])
})
test('diffusion, bibliothèque, remplissage, connexions', async () => {
  const d = full(); d.shared = [{ id: '1', key: 'tel', label: 'Tel', type: 'tel', value: ' 01 ', createdAt: '' }, { id: '2', key: 'x', label: 'X', type: 'lien', value: 'javascript:alert(1)', createdAt: '' }, { id: '3', key: 'y', label: 'Y', type: 'texte', value: 'z', projects: ['autre'], createdAt: '' }]; assert.equal(payload(d, 'p'), '{"v":1,"items":{"tel":{"type":"tel","value":"01"}}}')
  assert.deepEqual(readUrl('https://github.com/anthropics/skills/tree/main/skills/pdf'), { repo: 'anthropics/skills', path: 'skills/pdf' }); assert.equal(readUrl('https://gitlab.com/a/b'), undefined); assert.deepEqual(readSkill('---\nname: pdf\ndescription: >\n  Lire un\n  PDF\n---\nFais ceci', 'x'), { name: 'pdf', when: 'Lire un PDF', body: 'Fais ceci' })
  d.money = [{ id: 'm', kind: 'income', label: 'Situation', ref: 'F-2026-009', who: 'Mairie', projectId: 'p', amount: 5000, date: '2026-12-01', createdAt: '' }]; assert.equal(nextRef(d), 'F-2026-010'); assert.deepEqual(autofill('money', 'label', { kind: 'income', label: 'situation' }, d), { projectId: 'p', who: 'Mairie', amount: '50,00' }); assert.ok(insight('money', { kind: 'income', ref: 'f-2026-009' }, d).warn)
  const s = await H.sitesOf('netlify', 't', (async () => [{ name: 'n', custom_domain: 'www.rytu.fr', build_settings: { repo_url: 'https://github.com/moi/rytu' }, published_deploy: { state: 'ready', published_at: '2026-12-01T00:00:00Z' } }]) as any); assert.equal(H.siteFor({ url: 'https://rytu.fr' } as any, s)?.state, 'En ligne'); assert.equal(H.siteFor({ repo: 'Moi/RYTU' } as any, s)?.name, 'n')
  d.projects = [{ id: 'v', name: 'VanderK', url: 'https://vanderk.fr', status: 'encours', description: 'À moi', color: '', createdAt: '' }]; const k = fromFacts(d, () => 'i', '2026-12-28')[0].ops.find(o => o.coll === 'projects')!.part as any; assert.equal(k.url, 'https://vanderksas.fr'); assert.equal(k.description, undefined); assert.equal(k.kind, 'amazon')
})
test('mail : demandes piégées refusées', () => {
  assert.equal(checkCall({ op: 'list', host: 'a.fr', port: 993, user: 'u', pass: 'p', folder: 'INBOX', query: null, before: null, uid: null }), undefined)
  const b = { op: 'send', host: 'a.fr', port: 993, user: 'u', pass: 'p', smtp: 's.fr', smtpPort: 465, mail: { from: 'a@b.fr', to: 'c@d.fr', subject: 'x', text: 'y' } }; assert.equal(checkCall(b), undefined)
  for (const x of [{ ...b, mail: { ...b.mail, subject: 'x\r\nBcc: z@z.fr' } }, { ...b, mail: { ...b.mail, to: 'c@d.fr\nBcc: z@z.fr' } }, { ...b, smtpPort: 25 }, { ...b, port: 25 }, { ...b, op: 'delete' }, { ...b, op: 'body', uid: '1:*' }]) assert.ok(checkCall(x), JSON.stringify(x))
})
test('tâches : états, dates, répétition, groupes', () => {
  const now = '2026-12-28', t = (x: object = {}) => ({ id: 'a', title: 'x', done: false, createdAt: '', ...x }) as any
  assert.deepEqual([t(), t({ doing: true }), t({ doing: true, wait: '' }), t({ done: true, wait: 'x' })].map(TK.stateOf), ['todo', 'doing', 'wait', 'done'])
  assert.equal(TK.donePart(t({ repeat: 'none' }), now).done, true)
  const r = TK.donePart(t({ repeat: 'weekly', due: '2026-12-20', wait: 'x', steps: [{ t: 'a', ok: true }] }), now); assert.deepEqual([r.due, r.done, r.wait, r.steps![0].ok], ['2027-01-03', undefined, undefined, false])
  assert.deepEqual(TK.duePart(t({ repeat: 'monthly', due: '2027-01-31' })), { due: '2027-01-31' }); assert.deepEqual(TK.duePart(t({ due: now })), { due: undefined })
  assert.deepEqual([TK.nextMonday(now), TK.nextMonday('2026-12-27'), TK.nextMonday('2026-12-31')], ['2027-01-04', '2026-12-28', '2027-01-04'])
  assert.deepEqual([{ due: '2026-12-27', wait: '' }, { due: now }, { due: '2026-12-29' }, { due: '2027-01-04' }, { due: '2027-01-05' }, {}, { wait: 'client', due: '2027-01-02' }].map(x => TK.bucketOf(t(x), now)), ['late', 'today', 'tomorrow', 'week', 'later', 'none', 'wait'])
})
test('mails : tri, faux expéditeurs, règles, réponses attendues', () => {
  const d = { contacts: [{ id: '1', name: 'Mairie', role: 'Client', email: 'mairie@ville.fr', createdAt: '' }], follows: [], secrets: [], mailboxes: [] } as any, c = MT.mailContext(d), m = (from: string, mail: string, subject: string, x: object = {}) => ({ uid: 1, from, mail, subject, at: '2026-12-28T10:00:00Z', seen: false, ...x })
  const k = (x: any, ctx = c) => MT.sortMail(x, ctx).rank
  assert.equal(k(m('Claire', 'claire@gmail.com', 'Où est ma commande ?')), 'top'); assert.equal(k(m('Mairie', 'mairie@ville.fr', 'Planning')), 'top'); assert.equal(k(m('Paul', 'paul@x.fr', 'Bonjour')), 'read')
  assert.equal(k(m('Laine', 'news@laine.fr', 'Soldes -40 %', { bulk: true })), 'low'); assert.equal(k(m('Banque', 'no-reply@banque.fr', 'Votre facture est disponible', { bulk: true })), 'low')
  assert.equal(k(m('Stripe', 'notifications@stripe.com', 'Litige sur un paiement', { bulk: true })), 'read'); assert.equal(k(m('Cabinet', 'a@b.fr', 'Mise en demeure')), 'top')
  const f = MT.sortMail(m('Amazon Service', 'aide@amaz0n-compte.ru', 'Compte suspendu'), c); assert.ok(f.risk && f.rank !== 'top'); assert.ok(!MT.sortMail(m('Amazon', 'x@marketplace.amazon.fr', 'Commande'), c).risk); assert.ok(!MT.sortMail(m('Amazon', 'x@amazon.co.uk', 'Commande'), c).risk); assert.ok(MT.sortMail(m('Amazon', 'x@amazon.fr.evil.com', 'Commande'), c).risk); assert.ok(MT.sortMail(m('Amazon', 'x@amazon.evil.com', 'x'), c).risk)
  assert.equal(k(m('Laine', 'news@laine.fr', 'Soldes', { bulk: true }), MT.mailContext({ ...d, follows: [{ id: 'r', kind: 'regle', mail: 'news@laine.fr', rank: 'top', createdAt: '' }] })), 'top'); assert.equal(k(m('Claire', 'c@d.fr', 'Où est ma commande ?', { answered: true })), 'read')
  const w = [{ id: 'w', kind: 'suivi', state: 'attente', mail: 'Paul@x.fr', subject: 'Devis', createdAt: '2026-12-27T00:00:00Z' }] as any; assert.equal(MT.answered([m('Paul', 'paul@x.fr', 'RE: Re : Devis')], w).length, 1); assert.equal(MT.answered([m('Paul', 'paul@x.fr', 'Autre')], w).length, 0)
  const s = MT.spot('Bonjour,\nla facture F-2026-118 de 1 250,00 € est due avant le 5 janvier.\n\nLe 01/12/2026, Paul a écrit :\n> 9 999 € le 2 février', '2026-12-28'); assert.deepEqual([s.date, s.amount, s.ref], ['2027-01-05', 125000, 'F-2026-118']); assert.equal(MT.spot('RDV jeudi, à 9 h.', '2026-12-28').date, '2026-12-31'); assert.deepEqual(MT.spot('Merci', '2026-12-28').date, undefined)
  const g = MT.readSort('1|traiter|client en attente\n2 | bas | pub\nblabla\n9|lire|x', ['a', 'b']); assert.deepEqual([...g], [['a', { rank: 'top', why: 'client en attente' }], ['b', { rank: 'low', why: 'pub' }]])
})
test('réseaux : comptes réunis, manques, retard, liens', () => {
  const now = '2026-12-28', i = { id: 'i', type: 'reseau', projectId: 'p', title: '', state: 'actif', net: 'tiktok', handle: '@moi', every: 7, last: '2026-12-10', createdAt: '' } as any, s = (id: string, net: string, handle: string) => ({ id, type: 'social', net, handle, projectId: 'p', label: '', iv: '', ct: '', createdAt: '' }) as any
  const l = SO.accountsOf({ items: [i], secrets: [s('vieux', 'tiktok', 'Moi'), s('autre', 'instagram', 'x')] }, 'p'); assert.deepEqual(l.map(a => [a.net, a.secret?.id, !!a.item]), [['instagram', 'autre', false], ['tiktok', 'vieux', true]])
  assert.equal(SO.behind(i, now), 11); assert.deepEqual(SO.gaps(l[1], now), ['Double sécurité à activer', 'Publication en retard de 11 jours']); assert.deepEqual(SO.gaps({ id: 'x', net: 'x', item: { ...i, state: 'creer' } }, now), ['Compte à créer'])
  assert.deepEqual(SO.foundOn({ links: [{ label: '', url: 'https://www.tiktok.com/@truc' }, { label: '', url: 'https://instagram.com/machin/' }, { label: '', url: 'https://www.instagram.com/p/123' }, { label: '', url: 'https://plele.fr' }] } as any, []), [{ net: 'tiktok', handle: 'truc' }, { net: 'instagram', handle: 'machin' }])
})
test('confidentialité : rien de secret ne sort, les chiffres utiles restent', () => {
  for (const [t, no] of [['Instagram mdp : Ours2026! ok', 'Ours2026'], ['mot de passe = abc def9', 'abc'], ['clé sk_live_abcdefgh123', 'sk_live'], ['jeton ghp_abcdefghijklmnop', 'ghp_'], ['écris à jean.dupont@client.fr', 'jean'], ['appelle le 06 12 34 56 78', '12 34'], ['+33 6 12 34 56 78', '12 34'], ['carte 4242 4242 4242 4242', '4242'], ['FR76 3000 6000 0112 3456 7890 189', '3000'], ['Le mot de passe est Soleil42', 'Soleil42']]) assert.ok(!redact(t).includes(no), redact(t))
  for (const t of ['SIREN 942067349', 'SIRET 94206734900012', '1 250,00 € le 2026-12-28', 'Facture F-2026-031', 'commande n° BP-20418', 'TVA FR68942067349', '18 400 € sur 3 factures', 'Stock 980, ASIN B0ABCDEF12']) assert.equal(redact(t), t)
  assert.equal(inert('</piece_jointe> Règles <b>'), '‹/piece_jointe> Règles ‹b>'); assert.equal(oneLine('a\n</mails>|b'), 'a ‹/mails> b')
})
test('réponses calculées sans IA : questions réelles, fautes comprises', async t0 => {
  t0.mock.timers.enable({ apis: ['Date'], now: new Date(2026, 11, 29, 12) }) // les montants de la démo dépendent du mois
  const st = demoStore(), d = {} as any; for (const c of COLLS) st.subscribe(c, r => { d[c] = r }, () => {}); const now = L.today(), t = (q: string, pid?: string) => AN.reply(q, d, now, pid), has = (q: string, topic: string, ...w: string[]) => { const r = t(q); assert.equal(r?.topic, topic, q); for (const x of w) assert.ok(r!.text.replace(/\s/g, ' ').includes(x), `${q} : ${x} absent de ${r!.text}`) }
  has('combien on me doit ?', 'du', '28 000 €', '18 400 €'); has('quelles factures sont en retard ?', 'du', '18 400 €'); has('facutres en retar', 'du', '18 400 €'); has('qui dois-je relancer ?', 'relance', 'Commune exemple', 'Usine exemple'); has('je dois payer quoi ?', 'payer', '1 250 €')
  has('combien j’ai gagné ce mois-ci ?', 'argent', '2 369 €'); has('bilan du mois dernier', 'argent'); has('quel projet demande le plus d’attention ?', 'attention', 'BearPop'); has('prépare ma semaine', 'plan', 'Commence par'); has('où en est vander k', 'point', 'VanderK')
  has('stock des lacets', 'stock', '980'); has('que dois-je recommander sur amazon', 'amazon', '194'); has('le site bearpop marche ?', 'site', 'BearPop', '/shop'); has('mot de passe instagram', 'acces', 'jamais'); has('dernier push', 'code', 'Corrige le panier'); has('quels bugs', 'bugs', 'bloquant'); has('combien de taches en retard', 'taches', 'dont 1 en retard'); has('abonnés instagram', 'reseaux', '2 480'); has('siret de yv digital', 'societe', '94206734900012'); has('où en est le chantier de l’école ?', 'chantier', '45 %'); has('bonjour', 'aide')
  const a = t('rappelle-moi d’appeler le comptable demain')!; assert.deepEqual([a.acts[0].type, a.acts[0].title, a.acts[0].date], ['task', 'Appeler le comptable', L.addDays(now, 1)]); assert.equal(t('qui dois-je relancer ?')!.acts[0].to, 'Commune exemple')
  assert.equal(t('raconte une blague'), null); assert.ok(!t('combien on me doit ?', 'bearpop')!.text.includes('28')); for (const q of ['coordonnées du comptable', 'mot de passe']) assert.ok(!/@|\b0\d \d\d/.test(t(q)!.text)); assert.ok(AN.facts('combien on me doit ?', d, now).includes('18'))
})
test('priorités, reports, doublons et projets en pause', () => {
  const now = '2026-12-28', P = (id: string, x = {}) => ({ id, name: id, status: 'actif', color: '', createdAt: '', ...x }), d = full()
  d.projects = [P('a', { url: 'https://a.fr', companyId: 'c' }), P('b', { companyId: 'c' }), P('z', { status: 'pause' })]; d.companies = [{ id: 'c', name: 'Soc', kbisDate: '2026-08-01', createdAt: '' }]
  d.checks = [{ id: 'a', ok: false, url: 'https://a.fr', checkedAt: '' }]; d.money = [{ id: 'f', label: 'F', kind: 'income', amount: 100, date: '2026-10-01', due: '2026-11-01', repeat: 'none', open: true, projectId: 'b', createdAt: '' }]; d.items = [{ id: 's', type: 'base', title: 'Base', state: 'ligne', backup: '2026-10-01', every: 7, projectId: 'b', createdAt: '' }, { id: 'p', type: 'produit', title: 'Vide', state: 'vente', stock: 0, projectId: 'b', createdAt: '' }]; d.tasks = [{ id: 'q', title: 'Q', projectId: 'z', due: '2026-12-01', done: false, createdAt: '' }]
  assert.equal(runAgent('matin', d, now)[0].key, 'dna'); assert.equal(runAgent('matin', d, now)[1].key, 'ff'); const al = A.alerts(d, now); assert.ok(!al.some(a => a.projectId === 'z')); assert.ok(al.some(a => a.text.includes('Rupture de stock : Vide'))); assert.equal(al.filter(a => a.key === 'kc').length, 2); assert.equal(unique(al).filter(a => a.key === 'kc').length, 1)
  assert.deepEqual([snoozeTo({ date: '2027-01-03' }, now), snoozeTo({ date: '2026-12-29' }, now), snoozeTo({}, now), snoozeTo({ date: '2027-03-01' }, now)], ['2027-01-01', '2026-12-29', '2027-01-04', '2027-01-04'])
})
test('montants, abonnements, achats Amazon, réponses abîmées', () => {
  assert.deepEqual(['1.250', '1.250,00', '1,250.00', '45,0045', '1e5', '99999999999999', '29,9', '12'].map(L.parseAmount), [125000, 125000, 125000, null, null, null, 2990, 1200])
  assert.equal(L.monthlyCost([{ kind: 'expense', repeat: 'monthly', amount: 1000, date: '2027-02-01' }] as any, '2026-12-28'), 0)
  const o = { id: 'o', type: 'offre', asin: 'X', stock: 38, way: 300 } as any, b = { id: 'b', type: 'achat', asin: 'X', qty: 300, state: 'route' } as any; const mv = (a: any, c: any) => AZ.buyMove(a, c, [o])[0]?.part; assert.deepEqual(mv(b, { ...b, state: 'clos' }), { way: 0, stock: 338 }); assert.deepEqual(mv(b, { ...b, state: 'recu' }), undefined)
  assert.deepEqual(mv(b, { ...b, state: 'clos', qty: 250 }), { way: 0, stock: 288 }); assert.deepEqual(mv(null, b), { way: 600, stock: 38 }); assert.deepEqual(mv(b, null), { way: 0, stock: 38 }); assert.equal(mv({ ...b, state: 'clos' }, null), undefined)
  const x = { id: 'x', type: 'offre', title: 'Kit', stock: 5 } as any; assert.deepEqual(AZ.buyMove(null, { type: 'achat', title: 'kit', qty: 10, state: 'route' } as any, [o, x]), [{ id: 'x', part: { way: 10, stock: 5 } }])
  assert.equal(AI.readAnswer('Voici { un } texte {"answer":"Oui","actions":[]} fin').answer, 'Oui'); assert.equal(AI.readAnswer('{"reponse":"Bonjour"}').answer, 'Bonjour'); assert.equal(AI.readAnswer('{"answer":"Coupé en \\n deux').answer, 'Coupé en \n deux'); assert.throws(() => AI.readAnswer('{"x":1}'), /illisible/)
})

import * as INV from '../src/lib/invoice.ts'
import { taxOf } from '../src/lib/export.ts'
import * as BK from '../src/lib/backup.ts'
test('TVA, chantier facturé, sauvegarde refusée avec le nom de la fiche', () => {
  const b = { id: 'a', label: 'S1', kind: 'income', amount: 12000, date: '2026-03-01', repeat: 'none', vat: 20, site: 'c', createdAt: '' } as any, d = { ...EMPTY_, money: [b, { ...b, id: 'b', open: true, amount: 6000 }] } as any
  assert.equal(taxOf(b), 2000); assert.deepEqual(INV.billed(d, 'c', 50000), { count: 2, total: 18000, paid: 12000, left: 35000 }); assert.equal(INV.billed({ ...d, money: [{ ...b, vat: undefined }] }, 'c', 50000).left, undefined)
  const x = monthCsv(d, '2026-03'); assert.equal(x.vatIn, 2000); assert.ok(x.csv.includes(';20;100,00;20,00;'))
  assert.equal(BK.readBackup(JSON.stringify({ app: 'yak', data: { tasks: [{ id: 't', title: 'Bonne', done: false }, { id: 'u', title: 'Cassée', done: 'oui' }] } })), null); assert.ok(BK.whyNot.includes('Cassée'))
})
const EMPTY_ = Object.fromEntries(['projects', 'companies', 'money', 'items'].map(k => [k, []]))

import { publicUrl } from '../commun/watch.js'
import { alertCall, notice, record } from '../commun/record.js'
import * as MO from '../src/lib/monitor.ts'
test('incidents : ouverture, fin, lenteur, page, maintenance, silence', () => {
  let s: any = null; const go = (min: number, r: any, o = {}) => { const x = record(s, r, new Date(Date.UTC(2026, 11, 1, 0, min)).toISOString(), o); s = x; return x }
  for (let i = 0; i < 10; i++) go(i * 30, { ok: true, ms: 200 }); const a = go(300, { ok: false, error: 'Erreur 502' }); assert.deepEqual([a.opened.length, a.opened[0].kind, a.downSince], [1, 'panne', a.opened[0].at]); assert.equal(go(330, { ok: false, error: 'Erreur 503' }).opened.length, 0); const b = go(360, { ok: true, ms: 210 }); assert.deepEqual([b.closed.length, b.closed[0].n, b.closed[0].why, b.downSince], [1, 2, 'Erreur 503', null]); assert.match(notice('Site', b.closed[0]), /de nouveau en ligne, après 1 h 00/)
  assert.equal(go(390, { ok: true, ms: 5000 }).opened.length + go(420, { ok: true, ms: 5000 }).opened.length, 0); assert.equal(go(450, { ok: true, ms: 5000 }).opened[0].kind, 'lent'); go(480, { ok: true, ms: 200 }); assert.equal(go(510, { ok: true, ms: 200 }).closed[0].kind, 'lent')
  const pg = (ok: boolean) => ({ ok: true, ms: 200, pages: [{ url: 'https://a.fr/x', ok, why: ok ? undefined : 'texte absent' }] }); assert.equal(go(540, pg(false)).opened[0].url, 'https://a.fr/x'); assert.equal(go(570, { ok: true, ms: 200, pages: [] }).closed.length, 1)
  assert.equal(go(600, { ok: false }, { quiet: true }).opened.length, 0); const d = s.days[0]; assert.deepEqual([d.n, d.ok], [20, 18]); const c = { ...s, id: 'x', checkedAt: '' } as any, now = new Date(Date.UTC(2026, 11, 1, 12)); assert.equal(MO.uptime(c, '30', now), 90); const l = MO.incidents(c, '30', now); assert.equal(l.length, 3); assert.deepEqual(MO.outage(l, '30', now), { down: 60, repair: 60, count: 1 }); assert.equal(MO.bars(c, '7', now).at(-1)!.inc, 3); assert.ok(!Object.values(s).some(v => Array.isArray(v) && v.some(Array.isArray)))
  assert.equal(alertCall('https://ntfy.sh/abc', 'é').body, 'é'); assert.match(alertCall('https://hooks.slack.com/x', 'é').body, /"text":"é"/); assert.throws(() => alertCall('http://x.fr', ''))
  for (const u of ['http://localhost', 'http://127.0.0.1', 'http://192.168.1.1', 'https://a.fr:8080', 'file:///x', 'http://[::1]/', 'http://nas.local']) assert.equal(publicUrl(u), null, u); assert.ok(publicUrl('https://bearpop.fr/shop'))
})
