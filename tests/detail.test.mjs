import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { driver } from '../lanceur/acces.mjs'
import { detailOf, mask, shape, sudden } from '../lanceur/detail.mjs'
import { because, faultText, stillOf } from '../src/lib/suivi.ts'
import { alerts } from '../src/lib/alerts.ts'
const H = 36e5, D = 24 * H, now = Date.now(), iso = h => new Date(now - h * H).toISOString()
test('détail : rien de personnel ne sort', () => { const s = mask('échec pour jean.dupont@exemple.fr depuis 92.184.10.3, clé sk_live_abcdefgh123, tel 06 12 34 56 78, https://x.fr/a?token=abc123&b=1'); assert.ok(!/jean|92\.184|abcdefgh|12 34|abc123/.test(s)); assert.match(s, /b=1/); assert.equal(shape('Chunk https://x.fr/assets/Page-Ab12_x9Z.js?v=3 ligne 42'), shape('Chunk https://x.fr/assets/Page-Zz98-y1Q.js?v=8 ligne 7')) })
test('détail : semaines comparées, erreurs regroupées', async () => {
  const { DatabaseSync } = await import('node:sqlite'), file = join(mkdtempSync(join(tmpdir(), 'det-')), 'a.db'), d = new DatabaseSync(file), x = { engine: 'sqlite', ref: file, cfg: { file } }
  d.exec('create table visites (source text, session_id text, email text, timestamp text); create table crash_logs (message text, type text, url text, stack text, created_at text)'); for (let i = 0; i < 40; i++) d.prepare('insert into visites values (?,?,?,?)').run('localhost', 's' + i, 'a@b.fr', iso(200 + i)); for (let i = 0; i < 12; i++) d.prepare('insert into visites values (?,?,?,?)').run('google', 'g' + i % 3, 'a@b.fr', iso(i * 20)); for (let i = 0; i < 12; i++) d.prepare('insert into visites values (?,?,?,?)').run('google', 'h' + i, null, iso(180 + i))
  for (const [h, n] of [[2, 12], [20, 77], [300, 5]]) d.prepare('insert into crash_logs values (?,?,?,?,?)').run(`Ligne ${n} illisible`, 'fatal', 'https://x.fr/panier?email=a@b.fr', 'Error a@b.fr', iso(h)); d.prepare('insert into crash_logs values (?,?,?,?,?)').run('Toute neuve', 'error', '/a', null, iso(5)); d.close()
  const v = await detailOf(driver(x), x, { table: 'visites', by: 'timestamp' }), s = v.fields.find(f => f.k === 'source'); assert.deepEqual(v.n[1] > 40 && v.n[0] < 15, true); assert.equal(s.top[0][0], 'localhost'); assert.equal(s.top[0][1], 0); assert.match(because(v), /« localhost » \(provenance\) passe de 40 à 0/); assert.ok(!JSON.stringify(v).includes('a@b.fr') && !/"s1"|"g1"/.test(JSON.stringify(v)))
  const e = await detailOf(driver(x), x, { table: 'crash_logs', by: 'created_at', errors: true }); assert.deepEqual(e.groups.map(g => [g.n, g.d7, g.neuf]), [[3, 2, false], [1, 1, true]]); assert.deepEqual(e.groups[0].pages, ['/panier']); assert.ok(!JSON.stringify(e).includes('a@b.fr')); assert.match(faultText(e.groups), /2 fois en 7 jours/); await assert.rejects(detailOf(driver(x), x, { table: 'crash_logs"; drop', by: 'created_at' })); await assert.rejects(detailOf(driver(x), x, { table: 'visites', by: 'a b' }))
})
test('alertes : vague d’erreurs, arrêt net, automatisation muette', () => {
  assert.deepEqual(sudden({ tables: [{ n: 'crashLogs', by: 'createdAt', h24: 40, d7: 52 }, { n: 'analytics_events', by: 'timestamp', h24: 0, p7: 700, days: [] }, { n: 'bot_visits', by: 'timestamp', h24: 0, p7: 700, days: [] }] }).length, 2); assert.equal(sudden({ tables: [{ n: 'crashLogs', by: 'createdAt', h24: 16, d7: 65 }] }).length, 0)
  const C = ['projects', 'companies', 'tasks', 'deadlines', 'money', 'docs', 'contacts', 'mailboxes', 'follows', 'items', 'notes', 'journal', 'secrets', 'sync', 'checks', 'memories', 'library', 'agents', 'chats', 'meta', 'skills'], d = Object.fromEntries(C.map(c => [c, []])); d.projects = [{ id: 'p', name: 'P', status: 'actif', links: [], createdAt: iso(1) }]; const tr = [{ s: 'manque', a: { name: 'bienvenue' }, label: 'P', since: iso(3) }, { s: 'retard', a: { name: 'x', maybe: true }, label: 'P' }]
  d.sync = [{ id: 'db', projectId: 'p', at: iso(1), base: { kind: 'direct', ref: 'r', name: 'b', tables: [], total: 0, log: [], still: stillOf(tr), flow: { at: iso(1), since: '2027-01-01', tables: [{ n: 'crashLogs', r: 9, by: 'createdAt', d7: 9, p7: 1, last: iso(2) }] } } }]; const l = alerts(d, iso(0).slice(0, 10)).filter(a => ['base', 'bugs'].includes(a.page)); assert.deepEqual(l.map(a => a.page).sort(), ['base', 'bugs']); assert.ok(l.some(a => /bienvenue n’a pas réagi/.test(a.text)))
})
