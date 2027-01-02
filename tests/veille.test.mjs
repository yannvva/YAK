import { test } from 'node:test'
import assert from 'node:assert/strict'
import { chmodSync, existsSync, mkdtempSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { startup, watcher } from '../lanceur/veille.mjs'
import { folder, home, info, start } from '../lanceur/lanceur.mjs'
import { evolve, suspects } from '../commun/audit.js'
const MIN = 60_000, site = (id, o = {}) => ({ id, name: id.toUpperCase(), url: `https://${id}.fr/`, ...o })
function setup(o = {}) {
  const e = { t: Date.UTC(2027, 0, 2, 9), up: {}, said: [], calls: [], net: true, file: join(mkdtempSync(join(tmpdir(), 'yak-')), 'v.json'), audits: 0 }
  e.make = () => watcher({ file: e.file, now: () => new Date(e.t), tell: t => e.said.push(t), online: async () => e.net, home: async () => ({ ok: e.svc !== false, ms: 5, error: e.svc === false ? 'Service arrêté' : undefined }), look: async p => { if (p === '/absent') throw new Error('Dossier introuvable'); return { stack: [], scripts: ['start.sh'], run: null, git: { branch: 'main', dirty: 2, ahead: 1, commits: [{ at: '2027-01-01T00:00:00Z', msg: 'x' }] } } },
    check: async ({ url }) => { e.calls.push(url); const ok = e.net && e.up[url] !== false; return { ok, status: ok ? 200 : 502, ms: ok ? 100 : null, error: ok ? null : 'Erreur 502', pages: [], dom: o.dom } }, audit: async () => { e.audits++; return { at: new Date(e.t).toISOString(), items: [], info: {} } } }); e.w = e.make(); e.run = async min => { for (let i = 0; i < min; i++) { e.t += MIN; await e.w.turn() } }; return e
}
test('veilleur : 15 minutes entre deux tests, 2 pendant une panne, sans fausser la disponibilité', async () => {
  const e = setup(); await e.w.sync({ sites: [site('a'), site('b')], notify: true }); await e.run(31); const n = e.calls.filter(u => u.includes('//a')).length; assert.ok(n >= 3 && n <= 4, String(n))
  e.up['https://a.fr/'] = false; await e.run(31); const r = (await e.w.sync({})).checks.find(c => c.id === 'a'); assert.equal(r.ok, false); assert.equal(r.inc.length, 1); assert.ok(r.days[0].n - r.days[0].ok <= 3, 'les tests rapprochés ne comptent pas'); assert.ok(e.calls.filter(u => u.includes('//a')).length > n + 8)
  e.up['https://a.fr/'] = true; await e.run(3); assert.equal((await e.w.sync({})).checks[0].ok, true); assert.equal(e.said.filter(x => x.startsWith('A')).length, 3, e.said.join('|')); e.w.stop()
})
test('veilleur : sans Internet, aucun site n’est déclaré en panne', async () => { const e = setup(); await e.w.sync({ sites: [site('a')] }); await e.run(2); e.net = false; await e.run(40); const r = await e.w.sync({ test: ['a'] }); assert.equal(r.offline, true); assert.equal(r.checks[0].ok, true); assert.equal(r.checks[0].inc.length, 0); e.w.stop() })
test('veilleur : tout est gardé après un redémarrage, l’historique de la page repris une fois', async () => {
  const e = setup(), hist = [{ at: '2027-01-01T08:00:00.000Z', ok: true, ms: 90 }], seed = [{ id: 'a', url: 'https://a.fr/', ok: true, checkedAt: '2027-01-01T08:00:00.000Z', hist, days: [{ d: '2027-01-01', n: 1, ok: 1, ms: 90 }], inc: [] }, { id: 'z', url: 'https://z.fr/', hist }]
  await e.w.sync({ sites: [site('a')], seed }); await e.run(2); e.w.stop(); assert.equal(statSync(e.file).mode & 0o777, 0o600); e.w = e.make(); const r = await e.w.sync({}); assert.equal(r.checks.length, 1); assert.equal(r.checks[0].days.length, 2); assert.equal(e.audits, 1); await e.run(1500); assert.equal(e.audits, 2); e.w.stop()
})
test('veilleur : domaine bientôt expiré, une seule alerte par palier', async () => { const e = setup({ dom: '2027-01-11T12:00:00Z' }); await e.w.sync({ sites: [site('a')], notify: true }); await e.run(1); await e.run(60 * 24 * 3); const l = e.said.filter(x => /domaine/.test(x)); assert.equal(l.length, 2, l.join('|')); assert.match(l[0], /9 jours/); e.w.stop() })
test('projet local : dossier, service et alerte', async () => {
  const e = setup(), places = [{ id: 'bar', name: 'Barlenny', path: '/x', url: 'http://127.0.0.1:8765/' }, { id: 'no', name: 'Non', path: '/absent' }]; let r = await e.w.sync({ sites: [], places, notify: true }); assert.deepEqual(r.locals.map(x => [x.id, x.found, x.ok]), [['bar', true, true], ['no', false, undefined]]); assert.equal(r.locals[0].git.dirty, 2)
  e.svc = false; await e.run(6); r = await e.w.sync({}); assert.equal(r.locals[0].ok, false); assert.ok(e.said.some(x => /Barlenny : le service local ne répond plus/.test(x))); e.w.stop()
})
test('dossier sans package.json : start.sh le démarre, et rien d’autre', async () => {
  const d = mkdtempSync(join(tmpdir(), 'yak-')); assert.deepEqual(folder(d).scripts, []); writeFileSync(join(d, 'start.sh'), 'echo http://127.0.0.1:8765 pret'); assert.deepEqual(folder(d).scripts, ['start.sh']); assert.equal((await info(d)).installed, true); assert.throws(() => start(d, 'autre.sh'), /n’existe pas/)
  const r = start(d, 'start.sh'); assert.equal(r.running, true); await new Promise(x => setTimeout(x, 400)); const v = (await info(d)).run; assert.equal(v.code, 0); assert.equal(v.url, 'http://127.0.0.1:8765')
})
test('adresse locale : seulement cet ordinateur', async () => {
  for (const u of ['http://192.168.1.1/', 'https://a.fr', 'file:///etc', 'x']) assert.equal((await home(u)).ok, false, u); const s = createServer((q, r) => { r.statusCode = q.url === '/ko' ? 500 : 401; r.end() }); await new Promise(x => s.listen(0, '127.0.0.1', x)); const b = `http://127.0.0.1:${s.address().port}`; assert.equal((await home(b)).ok, true); assert.equal((await home(b + '/ko')).ok, false); s.close(); assert.match((await home(b)).error, /arrêté/)
})
test('démarrage avec le Mac : un fichier, retiré d’un clic', () => { const h = mkdtempSync(join(tmpdir(), 'yak-')), root = mkdtempSync(join(tmpdir(), 'y&k-')); const s = startup({ home: h, root }); assert.throws(() => s.set(true), /manque/); writeFileSync(join(root, 'lancer-yak.command'), ''); s.set(true); assert.equal(s.on(), true); assert.match(readFileSync(s.file, 'utf8'), /y&amp;k-/); s.set(false); assert.equal(s.on(), false); assert.ok(!existsSync(s.file)) })
test('diagnostic : nouveau, ancien et corrigé', () => {
  const A = (at, l) => ({ at, info: {}, items: l.map(([id, l, u]) => ({ id, g: 'google', l, t: id, ...(u && { u }) })) }), a = evolve(undefined, A('2027-01-01T00:00:00Z', [['x', 'warn'], ['y', 'bad', ['https://a.fr/1']]])); assert.ok(a.items.every(i => !i.n)); assert.deepEqual(suspects(a), ['https://a.fr/1'])
  const b = evolve(a, A('2027-01-02T00:00:00Z', [['x', 'ok'], ['y', 'bad'], ['z', 'warn']])); assert.deepEqual(b.items.filter(i => i.n).map(i => i.id), ['z']); assert.equal(b.items[1].s, '2027-01-01T00:00:00Z'); assert.deepEqual(b.fixed.map(f => f.id), ['x'])
  const c = evolve(b, A('2027-01-03T00:00:00Z', [['x', 'warn'], ['y', 'bad'], ['z', 'warn']])); assert.equal(c.fixed, undefined); assert.ok(c.items.find(i => i.id === 'z').n); assert.ok(!evolve(c, A('2027-01-12T00:00:00Z', [['z', 'warn']])).items[0].n)
})
