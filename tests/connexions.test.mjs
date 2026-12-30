import test from 'node:test'
import assert from 'node:assert/strict'
import { createServer } from 'node:net'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { finder, inEnv, inStripe, kindOf } from '../lanceur/trouver.mjs'
import { mcp } from '../lanceur/mcp.mjs'
import { checkCall, mailbox } from '../commun/mail.js'
import { dueCheck, hasFound, matchName } from '../src/lib/trouve.ts'
import { supaKey, supaProjects } from '../src/lib/mcp.ts'
import { publicSupabaseKey } from '../src/lib/services.ts'

const jwt = role => `eyJhbGciOiJIUzI1NiJ9.${Buffer.from(JSON.stringify({ role })).toString('base64url')}.signature`, RK = 'rk_' + 'live_' + 'a'.repeat(24), GH = 'gho_' + 'b'.repeat(36), REF = 'abcdefghijklmnopqrst'
test('retrouver : chaque clé est reconnue, les clés trop puissantes sont écartées', () => {
  assert.equal(kindOf(RK).to, 'stripe'); assert.ok(kindOf('sk_' + 'live_' + 'x'.repeat(24)).no); assert.ok(kindOf('sb_' + 'secret_abcdefgh').no); assert.ok(kindOf(jwt('service_role')).no); assert.equal(kindOf(jwt('anon')).part, 'key'); assert.equal(kindOf('bonjour'), null); assert.equal(kindOf('sk-' + '0a'.repeat(16)).name, 'DeepSeek')
  const r = inEnv([`# note\nVITE_SUPABASE_URL="https://${REF}.supabase.co"\nVITE_SUPABASE_ANON_KEY=${jwt('anon')} # publique\nSTRIPE_SECRET_KEY='${'sk_' + 'live_' + 'x'.repeat(24)}'`, `VITE_SUPABASE_PUBLISHABLE_KEY=sb_publishable_abcdefghijkl`])
  assert.deepEqual(r.no, ['Stripe à accès complet']); assert.equal(r.out.length, 1); assert.equal(JSON.parse(r.out[0].value).key, 'sb_publishable_abcdefghijkl')
  const s = inStripe(`color = "auto"\n[default]\ndisplay_name = "BearPop"\nlive_mode_api_key = "${RK}"\nlive_mode_key_expires_at = "2027-03-01"\ntest_mode_api_key = "rk_test_zzz"\n[autre]\nlive_mode_api_key = "${'sk_' + 'live_' + 'q'.repeat(20)}"`); assert.equal(s.length, 1); assert.equal(s[0].who, 'BearPop'); assert.equal(s[0].expires, '2027-03-01')
})
test('retrouver : des noms d’abord, la valeur une seule fois et seulement sur demande', async () => {
  const home = mkdtempSync(join(tmpdir(), 'yak-')), code = join(home, 'rytu'); try {
    mkdirSync(join(home, '.config', 'stripe'), { recursive: true }); mkdirSync(join(home, 'Downloads')); mkdirSync(code); writeFileSync(join(home, '.config', 'stripe', 'config.toml'), `[default]\nlive_mode_api_key = "${RK}"\n`)
    writeFileSync(join(home, 'Downloads', 'client_secret_1.json'), '{"web":{"client_id":"x"}}'); writeFileSync(join(home, 'Downloads', 'client_secret_2.json'), JSON.stringify({ installed: { client_id: '1-a.apps.googleusercontent.com' } })); writeFileSync(join(code, '.env.local'), `U=https://${REF}.supabase.co\nK=sb_publishable_abcdefghijkl\nS=${'sb_' + 'secret_zzzzzzzz'}`)
    const T = finder({ home, win: false, env: {}, run: async () => '', git: async () => GH, get: async u => /11434/.test(u) ? new Response('{"models":[{},{}]}') : Promise.reject(new Error('fermé')) }), r = await T.find({ projects: [{ id: 'p1', path: code }, { id: 'p2', path: '//serveur/partage' }, { id: 'p3', path: '../..' }, { id: 'p4' }] })
    assert.deepEqual(r.list.map(x => x.to).sort(), ['github', 'google', 'local', 'stripe', 'supabase']); assert.ok(![RK, GH, 'sb_publishable', 'sb_' + 'secret'].some(k => JSON.stringify(r).includes(k))); assert.equal(r.list.find(x => x.to === 'supabase').project, 'p1'); assert.deepEqual(r.no, [{ name: 'Supabase à accès complet', project: 'p1' }])
    const g = r.list.find(x => x.to === 'github'); assert.equal(T.take({ id: g.id }).value, GH); assert.throws(() => T.take({ id: g.id }), /expiré/); assert.throws(() => T.take({ id: '__proto__' }), /expiré/)
    assert.deepEqual((await T.find({ only: 'google' })).list.map(x => x.to), ['google'])
  } finally { rmSync(home, { recursive: true, force: true }) }
})
test('Microsoft : un code court, puis un accès renouvelé, sans clé secrète', async () => {
  const seen = [], J = (b, s = 200) => new Response(JSON.stringify(b), { status: s, headers: { 'content-type': 'application/json' } }), id = '1b2c3d4e-0000-4000-8000-000000000000'; let ok = false
  const M = mcp({ find: async () => [{ address: '93.184.216.34' }], get: async (u, o) => { const b = new URLSearchParams(o.body); seen.push([u, b]); if (/devicecode/.test(u)) return J({ device_code: 'DC', user_code: 'ABCD-1234', verification_uri: 'https://microsoft.com/devicelogin', interval: 3, expires_in: 900 }); if (b.get('grant_type') === 'refresh_token') return J({ access_token: 'm2', refresh_token: 'r2', expires_in: 3600 }); return ok ? J({ access_token: 'm1', refresh_token: 'r1', expires_in: 3600 }) : J({ error: 'authorization_pending' }, 400) } })
  await assert.rejects(async () => M.account({ kind: 'microsoft', id: 'faux' }), /incorrect/); const s = await M.account({ kind: 'microsoft', id }); assert.equal(s.code, 'ABCD-1234'); assert.match(seen[0][1].get('scope'), /IMAP\.AccessAsUser\.All .*SMTP\.Send offline_access/); assert.ok(!JSON.stringify(s).includes('DC'))
  assert.equal((await M.result({ state: s.state })).conn, undefined); assert.equal(seen.length, 1, 'le rythme demandé par Microsoft est respecté')
  const now = Date.now; try { Date.now = () => now() + 4000; assert.equal((await M.result({ state: s.state })).conn, undefined); ok = true; Date.now = () => now() + 8000; const { conn } = await M.result({ state: s.state }); assert.equal(conn.access, 'm1'); assert.equal(conn.refresh, 'r1'); const n = await M.renew({ conn }); assert.equal(n.conn.access, 'm2'); assert.equal(n.conn.refresh, 'r2'); assert.match(seen.at(-1)[0], /^https:\/\/login\.microsoftonline\.com\//) } finally { Date.now = now }
})
test('Microsoft : une page de connexion étrangère est refusée', async () => {
  const M = mcp({ find: async () => [{ address: '93.184.216.34' }], get: async () => new Response(JSON.stringify({ device_code: 'x', user_code: 'y', verification_uri: 'https://microsoft.com.pirate.fr/' })) }); await assert.rejects(async () => M.account({ kind: 'microsoft', id: '1b2c3d4e-0000-4000-8000-000000000000' }), /refuse/)
})
test('boîte mail : l’accès Google ou Microsoft part en XOAUTH2, jamais en mot de passe', async () => {
  const got = []; const srv = createServer(c => { c.write('* OK [CAPABILITY IMAP4rev1 AUTH=XOAUTH2 SASL-IR] prêt\r\n'); let buf = ''; c.on('error', () => {}); c.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\r\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 2); got.push(l); const [tag, cmd] = l.split(' '); const C = (cmd ?? '').toUpperCase(); if (C === 'CAPABILITY') c.write('* CAPABILITY IMAP4rev1 AUTH=XOAUTH2 SASL-IR\r\n'); if (C === 'LIST' || C === 'XLIST') c.write('* LIST (\\HasNoChildren) "/" "INBOX"\r\n'); if (C === 'LOGOUT') c.write('* BYE\r\n'); c.write(`${tag} OK fait\r\n`) } }) })
  await new Promise(ok => srv.listen(0, '127.0.0.1', ok)); try {
    const d = { op: 'folders', host: '127.0.0.1', port: srv.address().port, user: 'yann@rytu.fr', pass: '', access: 'ya29.jeton' }; const r = await mailbox(d, { secure: false, doSTARTTLS: false }); assert.ok(r.folders.some(f => f.path === 'INBOX'))
    const a = got.find(l => /AUTHENTICATE XOAUTH2/i.test(l)); assert.ok(a, got.join('|')); assert.equal(Buffer.from(a.split(' ').at(-1), 'base64').toString(), 'user=yann@rytu.fr\x01auth=Bearer ya29.jeton\x01\x01'); assert.ok(!got.some(l => / LOGIN /i.test(l)))
  } finally { srv.close() }
  const base = { op: 'folders', host: 'imap.gmail.com', port: 993, user: 'a@b.fr' }; assert.ok(checkCall({ ...base, pass: '' })); assert.ok(checkCall({ ...base, pass: '', access: 'x\r\ny' })); assert.equal(checkCall({ ...base, pass: '', access: 'ya29.x' }), undefined)
})
test('Supabase et rapprochement : bases, clé publique et bon projet, sans deviner à tort', () => {
  const T = `Voici :\n[{"id":"${REF}","name":"rytu-prod","region":"eu"},{"id":"trop-court","name":"x"}]`; assert.deepEqual(supaProjects(T), [{ id: REF, name: 'rytu-prod' }]); assert.deepEqual(supaProjects('rien'), [])
  assert.equal(supaKey(`[{"api_key":"${jwt('anon')}"},{"api_key":"sb_publishable_abcdefghijkl"}]`, publicSupabaseKey), 'sb_publishable_abcdefghijkl'); assert.equal(supaKey(`"${jwt('service_role')}"`, publicSupabaseKey), undefined)
  const l = [{ id: '1', name: 'RYTU', url: 'https://rytu.fr' }, { id: '2', name: 'BearPop', url: 'https://www.bearpop.fr' }, { id: '3', name: 'DCR', url: '' }]; assert.equal(matchName('rytu-prod', l)?.id, '1'); assert.equal(matchName('Bear Pop', l)?.id, '2'); assert.equal(matchName('test', l), undefined); assert.equal(matchName('rytu et bearpop', l), undefined)
  const d = { secrets: [{ id: 'cx-github' }, { id: 'cx-stripe-2' }], projects: [{ id: '1', supabaseKey: 'k' }], ai: [{ url: 'http://localhost:11434/v1' }] }, F = (to, pid = '', url) => hasFound(d, { to }, pid, url, x => x); assert.ok(F('github') && F('stripe', '2') && !F('stripe', '1') && F('supabase', '1') && F('local', '', 'http://localhost:11434/v1') && !F('netlify'))
  assert.ok(dueCheck(null, 1e13) && dueCheck('2026-12-29T00:00:00Z', Date.parse('2026-12-30T00:00:00Z')) && !dueCheck('2026-12-30T00:00:00Z', Date.parse('2026-12-30T03:00:00Z')))
})
