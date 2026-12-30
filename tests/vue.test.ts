import test from 'node:test'
import assert from 'node:assert/strict'
import { curve, fromMark, gain, parseFans, reading } from '../src/lib/fans.ts'
import { bugOf, moves, noted, view } from '../src/lib/vue.ts'
import { COLLS } from '../src/types.ts'
import { fansOf } from '../lanceur/lanceur.mjs'
test('abonnés : le nombre est lu quelle que soit son écriture', () => {
  for (const [t, n] of [['1 234 abonnés', 1234], ['12,3 k abonnés', 12300], ['1.2M Followers', 1200000], ['2,480 followers, 120 following', 2480], ['12 345 12,3 K followers', 12345], ['320 abonnés', 320], ['1,23 k d’abonnés', 1230], ['4 personnes suivent', 4]] as const) assert.equal(parseFans(t)?.n, n, t)
  assert.equal(parseFans('120 publications'), null); assert.equal(parseFans('1,2 k abonnés')!.about, true)
  const m = fromMark('YAK-ABONNES https://www.instagram.com/bearpop/ 2 481 2 481 abonnés | 45 publications')!; assert.equal(m.url, 'https://www.instagram.com/bearpop/'); assert.equal(m.n, 2481); assert.equal(fromMark('bonjour 12 abonnés'), null)
})
test('abonnés : un relevé par jour, gain honnête sur la période', () => {
  let i: any = { fans: 100 }; i = { ...i, ...reading(i, 110, '2026-12-01') }; i = { ...i, ...reading(i, 112, '2026-12-01') }; assert.equal(i.log.length, 1); assert.equal(gain(i, 7, '2026-12-30'), null)
  i = { ...i, ...reading(i, 130, '2026-12-20') }; i = { ...i, ...reading(i, 150, '2026-12-30') }; assert.deepEqual(gain(i, 7, '2026-12-30'), { n: 20, from: '2026-12-20', short: false }); assert.deepEqual(gain(i, 90, '2026-12-30'), { n: 38, from: '2026-12-01', short: true }); assert.equal(curve([i], 30, '2026-12-30').at(-1)![1], 150)
})
test('vue 360 : ce qui ne va pas est situé, et noté une seule fois', () => {
  const now = '2026-12-30'; const p = { id: 'x', name: 'X', kind: 'site', url: 'https://x.fr', repo: 'a/b', status: 'actif', color: '#000', createdAt: now } as any
  const e: any = { ...Object.fromEntries(COLLS.map(k => [k, []])), projects: [p], checks: [{ id: 'x', url: 'https://x.fr', ok: true, ms: 3000, checkedAt: now, pages: [{ url: 'https://x.fr/panier', ok: false, why: 'erreur 500' }] }], sync: [{ id: 'gh-x', projectId: 'x', at: now, github: { repo: 'a/b', url: 'u', branch: 'main', pushedAt: now + 'T00:00:00Z', commits: [], run: { name: 'Tests', status: 'completed', result: 'failure', at: now, url: 'https://github.com/r', branch: 'main' }, issues: [], deploy: null } }] }
  const v = view(p, e, now); assert.deepEqual(v.bad.map(b => [b.level, b.where]), [['haut', 'x.fr/panier'], ['haut', 'a/b, branche main'], ['moyen', 'x.fr']]); assert.equal(v.score, 40); assert.ok(v.blind.includes('Stripe pas relié'))
  const b = bugOf(v.bad[0], p, 'b1', now); assert.equal(b.url, 'https://x.fr/panier'); assert.equal(noted(v.bad[0], e, 'x'), false); assert.equal(noted(v.bad[0], { items: [b] }, 'x'), true); assert.equal(view(p, { ...e, items: [b] }, now).bad.length, 3); assert.equal(view({ ...p, url: '', repo: '' }, { ...e, checks: [], sync: [] }, now).score, null)
})
test('abonnés : la lecture respecte robots.txt', async () => {
  const find = async () => [{ address: '93.184.216.34' }], get = (rob: string, body: string) => async (u: any) => new Response(/robots/.test(String(u.href ?? u)) ? rob : body, { headers: { 'content-type': 'text/html' } })
  assert.deepEqual(await fansOf({ url: 'https://reseau.fr/x' }, get('User-agent: *\nDisallow: /', '') as never, find as never), { no: true }); assert.equal((await fansOf({ url: 'https://reseau.fr/x' }, get('', '<script>{"followerCount":4321}</script>') as never, find as never)).text, '4321 followers')
  assert.match((await fansOf({ url: 'https://yt.fr/@x' }, get('', '{"content":"1,23 k abonnés"}') as never, find as never)).text!, /1,23 k/)
})
test('ce qui a changé : réglé, nouveau, abonnés, et rien d’inventé quand une source se tait', () => {
  const now = '2026-12-30', p = { id: 'x', name: 'X', kind: 'site', url: 'https://x.fr', status: 'actif', color: '#000', createdAt: now } as any, base: any = { ...Object.fromEntries(COLLS.map(k => [k, []])), projects: [p] }, fan = (n: number) => [{ id: 'i', type: 'reseau', projectId: 'x', title: 'I', state: 'actif', net: 'instagram', handle: '@x', fans: n, createdAt: now }], chk = (ok: boolean, page: boolean) => [{ id: 'x', url: 'https://x.fr', ok, ms: 200, checkedAt: now, pages: [{ url: 'https://x.fr/panier', ok: page, why: 'erreur 500' }] }]
  const a = view(p, { ...base, checks: chk(true, false), items: fan(100) }, now), b = view(p, { ...base, checks: chk(true, true), items: fan(112) }, now), t = moves(a, b).map(x => [x.tone, x.text]); assert.deepEqual(t, [['ok', 'Réglé : Page abîmée : erreur 500'], ['ok', '+12 abonnés, 112 au total']]); assert.deepEqual(moves(b, b), [])
  assert.deepEqual(moves(b, a).map(x => x.tone), ['non', 'non']); assert.deepEqual(moves(a, view(p, { ...base, items: fan(100) }, now)), [], 'un site plus testé ne règle rien')
})
