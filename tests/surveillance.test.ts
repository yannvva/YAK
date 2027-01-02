import { test } from 'node:test'
import assert from 'node:assert/strict'
import { audit, blocksAll, readPage } from '../commun/audit.js'
import { readRegistrar } from '../commun/check.js'
import { record } from '../commun/record.js'
import * as M from '../src/lib/monitor.ts'

type Page = { status?: number; body?: string; h?: Record<string, string>; url?: string }
const good = `<!doctype html><html lang="fr"><head><title>Atelier Dupont, menuiserie à Lyon</title><meta name="viewport" content="width=device-width"><meta content="Menuiserie sur mesure à Lyon : escaliers, cuisines et rangements fabriqués dans notre atelier, devis gratuit." name="description"><meta property="og:image" content="/p.jpg"><link rel="canonical" href="https://a.fr/"></head><body><h1>Menuiserie</h1><p>${'mot '.repeat(90)}</p><a href="/devis">Devis</a><a href="https://ailleurs.fr">x</a></body></html>`
const safe = { 'strict-transport-security': 'max-age=1', 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff', 'content-security-policy': "default-src 'self'", 'content-encoding': 'br', 'content-type': 'text/html' }
const web = (P: Record<string, Page>) => ({ cert: async () => ({ ok: true, why: '', by: 'LE', proto: 'TLSv1.3' }), mx: async () => [{ exchange: 'mx', priority: 1 }], txt: async (h: string) => h.startsWith('_dmarc') ? [['v=DMARC1; p=reject']] : [['v=spf1 include:x -all']], get: async (u: string) => { const k = String(u), p = P[k] ?? { status: 404 }, r = new Response(p.body ?? '', { status: p.status ?? 200, headers: p.h ?? { 'content-type': 'text/html' } }); Object.defineProperty(r, 'url', { value: p.url ?? k }); return r } })
const base: Record<string, Page> = { 'https://a.fr/': { body: good, h: safe }, 'http://a.fr/': { url: 'https://a.fr/' }, 'https://www.a.fr/': { url: 'https://a.fr/' }, 'https://a.fr/robots.txt': { body: 'User-agent: *\nDisallow: /admin\nSitemap: https://a.fr/plan.xml', h: { 'content-type': 'text/plain' } }, 'https://a.fr/plan.xml': { body: '<urlset><url><loc>https://a.fr/</loc></url><url><loc>https://a.fr/devis</loc></url></urlset>' }, 'https://a.fr/devis': {} }
const run = async (x: Record<string, Page> = {}, o = {}) => { const r = await audit('https://a.fr', { ...web({ ...base, ...x }), ...o }); return { r, lv: (id: string) => r.items.find(i => i.id === id)?.l, t: (id: string) => r.items.find(i => i.id === id)?.t ?? '' } }

test('diagnostic : un site soigné n’a aucun défaut', async () => { const { r } = await run(); assert.deepEqual(r.items.filter(x => x.l !== 'ok').map(x => x.id), []); assert.ok(r.items.length > 18); assert.ok(r.items.every(x => x.l === 'ok' || x.h || x.g === 'mail')) })
test('diagnostic : chaque défaut est reconnu', async () => {
  const bad = await run({ 'https://a.fr/': { body: '<html><head><meta name="robots" content="noindex"><link rel="canonical" href="https://b.fr/"></head><body><img src="http://a.fr/x.png"><a href="/mort">x</a></body></html>' }, 'http://a.fr/': {}, 'https://www.a.fr/': {}, 'https://a.fr/devis': { status: 500 }, 'https://a.fr/.env': { body: 'API_KEY=abc', h: { 'content-type': 'text/plain' } } }, { cert: async () => ({ ok: false, why: 'CERT_HAS_EXPIRED' }), txt: async () => [] })
  for (const id of ['cert', 'fuite', 'index', 'plan', 'titre', 'canon', 'mobile', 'liens']) assert.equal(bad.lv(id), 'bad', id)
  for (const id of ['redir', 'hsts', 'cadre', 'mixte', 'desc', 'texte', 'partage', 'www', 'spf', 'dmarc']) assert.equal(bad.lv(id), 'warn', id); assert.match(bad.t('liens'), /1 lien cassé/)
  assert.ok(!JSON.stringify(bad.r).includes('abc'), 'le contenu d’un fichier privé n’est jamais gardé')
})
test('diagnostic : pas de fausse alerte', async () => {
  // Une application qui rend sa page d'accueil partout n'expose pas ses fichiers privés
  const spa = await run({ 'https://a.fr/.env': { body: good }, 'https://a.fr/.git/HEAD': { body: good } }); assert.equal(spa.lv('fuite'), 'ok')
  // Un site qui refuse les robots n'a pas de lien cassé
  assert.equal((await run({ 'https://a.fr/devis': { status: 403 } })).lv('liens'), 'ok'); await assert.rejects(run({ 'https://a.fr/': { status: 403 } }), /refuse/); await assert.rejects(audit('http://192.168.1.1'), /non reconnue/)
  assert.ok(blocksAll('User-agent: *\nDisallow: /')); assert.ok(!blocksAll('User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nAllow: /')); assert.ok(!blocksAll('User-agent: *\nDisallow: /\nUser-agent: Googlebot\nDisallow: /tmp')); assert.ok(!blocksAll('User-agent: *\nDisallow:'))
  assert.equal(readPage('<title>Kits d&#x27;ours &amp; caf&#233;</title>').title, "Kits d'ours & café"); assert.equal(readPage('<!-- <h1>non</h1> --><script>"<h1>"</script><h1>oui</h1>').h1, 1)
})
test('registre : le vendeur du domaine est lu', () => { assert.equal(readRegistrar({ entities: [{ roles: ['registrar'], vcardArray: ['vcard', [['version', {}, 'text', '4.0'], ['fn', {}, 'text', 'OVH']]] }] }), 'OVH'); assert.equal(readRegistrar({}), null) })
const P = (id: string, o = {}) => ({ id, name: id, status: 'actif', color: '', createdAt: '', url: `https://${id}.fr`, ...o }) as any
test('lenteur : commune à tous les sites, c’est la connexion ; sur un seul, c’est lui', () => {
  const at = (i: number) => new Date(Date.UTC(2027, 0, 2, 8, i * 15)).toISOString(), C = (id: string, ms: number[]) => ({ id, ok: true, url: `https://${id}.fr/`, checkedAt: at(9), hist: ms.map((m, i) => ({ at: at(i), ok: true, ms: m })) }) as any
  const all = [C('a', [200, 210, 190, 5000, 200, 205]), C('b', [400, 380, 410, 8000, 390, 400]), C('c', [100, 110, 90, 7000, 100, 4000])], skip = M.noise(all); assert.equal(skip.size, 3); assert.equal(M.speed(all[0], skip)!.p95, 210); assert.equal(M.speed(all[2], skip)!.p95, 4000); assert.equal(M.noise([all[0]]).size, 0)
  let s: any = null; for (let i = 0; i < 8; i++) s = record(s, { ok: true, ms: i > 3 ? 6000 : 200, net: i > 3 }, at(i)); assert.equal(s.inc.length, 0); assert.equal(s.days[0].ms, 200)
})
test('temps suivi : les tests serrés ne comptent qu’une heure', () => {
  const now = new Date(2027, 0, 2, 11, 59), h = (d: number, hr: number, m = 0) => new Date(2027, 0, d, hr, m).toISOString(); let s: any = null; for (let m = 0; m < 50; m += 5) s = record(s, { ok: true, ms: 100 }, h(1, 9, m), { day: '2027-01-01' }); s = record(s, { ok: true, ms: 100 }, h(2, 10), { day: '2027-01-02' })
  assert.deepEqual(M.coverage({ ...s, id: 'x' } as any, '30', now), { pct: 6, tests: 11, days: 2 }); assert.equal(M.coverage({ id: 'x' } as any, '7', now), null)
})
test('priorités : le domaine d’abord, un défaut commun sur une seule ligne, les points acceptés écartés', () => {
  const item = (id: string, l: string) => ({ id, g: 'securite', l, t: 'Point ' + id, h: 'Corrige' }), chk = (id: string, items: any[], o = {}) => ({ id, ok: true, url: `https://${id}.fr/`, checkedAt: '', audit: { at: '', items, info: {} }, ...o }) as any
  const a = { p: P('a'), c: chk('a', [item('hsts', 'warn'), item('plan', 'bad')], { domainExpires: '2027-01-11', registrar: 'OVH' }) }, b = { p: P('b', { skip: [M.passKey('dmarc')] }), c: chk('b', [item('hsts', 'warn'), item('dmarc', 'warn')]) }, l = M.actions([a, b], '2027-01-02')
  assert.deepEqual(l.map(x => [x.kind, x.lvl, x.ps.length]), [['domaine', 0, 1], ['diag', 1, 1], ['diag', 2, 2]]); assert.match(l[0].title, /expire dans 9 jours/); assert.match(l[0].why, /OVH/); assert.equal(M.mark100(a.c, a.p), 80); assert.equal(M.mark100(b.c, b.p), 95); assert.match(M.auditText(a.p, a.c), /À corriger\n- Point plan/)
})
