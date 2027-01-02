import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, mkdtempSync, openSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { copiesOf, verdict } from '../src/lib/radar.ts'
import { faulty, fields, gitOf, hide, logoIn, loose, newest, places, psLines, radar, remote, repos, rootOf } from '../lanceur/radar.mjs'
const base = () => realpathSync(mkdtempSync(join(tmpdir(), 'yak-')))
test('radar : les secrets sont masqués, le reste se lit', () => {
  for (const [t, no] of [['DATABASE_URL=postgres://u:motdepasse@h/db', 'motdepasse'], ['node a --token abcdef123', 'abcdef123'], ['Authorization: Bearer abcdefghijk', 'abcdefghijk'], ['OPENAI_API_KEY="sk-proj-abcdefghijklmnop"', 'abcdefghijklmnop'], ['{"password":"hunter22"}', 'hunter22'], ['jwt eyJhbGciOiJIUzI1.eyJzdWIiOiIx.abc_def', 'eyJzdWIi'], ['STRIPE=sk_live_abcdefghijklmnop', 'abcdefghijklmnop']]) assert.ok(!hide(t).includes(no), hide(t))
  assert.equal(hide('vite --port 5173 ready in 300 ms'), 'vite --port 5173 ready in 300 ms'); assert.ok(faulty('Error: boom') && !faulty('Found 0 errors. Watching') && !faulty('tout va bien'))
})
test('radar : lecture des listes de macOS', () => {
  assert.deepEqual(fields('p12\ncnode\nf21\nn*:3000\nf22\nn[::1]:3001\np13\ncpy\nf4\nn127.0.0.1:8765\n'), [{ pid: 12, cmd: 'node', fd: '21', n: '*:3000' }, { pid: 12, cmd: 'node', fd: '22', n: '[::1]:3001' }, { pid: 13, cmd: 'py', fd: '4', n: '127.0.0.1:8765' }])
  const p = psLines('  12     1 01-02:03:04   1.5  20480 ttys003  node server.js --x\n', Date.parse('2027-01-02T12:00:00Z')).get(12); assert.deepEqual(p, { ppid: 1, since: '2027-01-01T09:56:56.000Z', cpu: 1.5, mem: 20, tty: true, cmd: 'node server.js --x' })
})
test('radar : dossiers de projet, sans fouiller Documents ni la bibliothèque', () => {
  const h = base(); for (const d of ['orca/a/.git', 'orca/a/src/deep', 'orca/groupe/b', 'orca/groupe/b/node_modules/x', 'Documents/c/.git', 'Library/d/.git', 'orca/.cache/e/.git']) mkdirSync(join(h, d), { recursive: true }); writeFileSync(join(h, 'orca/groupe/b/package.json'), '{}'); writeFileSync(join(h, 'orca/groupe/b/node_modules/x/package.json'), '{}')
  assert.deepEqual(places([join(h, 'orca/a'), join(h, 'Documents/c'), '/etc/x'], h), [join(h, 'orca')]); assert.deepEqual(repos(places([], h)).sort(), [join(h, 'orca/a'), join(h, 'orca/groupe/b')])
  mkdirSync(join(h, 'seul/.git'), { recursive: true }); mkdirSync(join(h, 'OneDrive/.git'), { recursive: true }); mkdirSync(join(h, 'vide')); assert.deepEqual(loose(h), [join(h, 'seul')]); assert.equal(rootOf(join(h, 'orca/a/src/deep'), h), join(h, 'orca/a')); assert.equal(rootOf(join(h, 'Library/d'), h), null); assert.equal(rootOf('/usr/bin', h), null); assert.equal(rootOf(h, h), null)
})
test('radar : un vrai serveur est vu avec son port, son titre et son journal', { skip: process.platform === 'win32' }, async t => {
  try { execFileSync('which', ['lsof']) } catch { return t.skip('lsof absent') }
  const h = base(), d = join(h, 'dev', 'atelier'); mkdirSync(join(d, 'logs'), { recursive: true }); execFileSync('git', ['init', '-q', '-b', 'main'], { cwd: d }); writeFileSync(join(d, 'neuf.txt'), 'x'); writeFileSync(join(d, 's.js'), "const s=require('http').createServer((q,r)=>{r.setHeader('content-type','text/html');r.end('<title>Mon atelier</title>')}).listen(0,'127.0.0.1',()=>{console.log('port '+s.address().port);console.error('Error: base absente, token=abcdef999')})")
  const fd = openSync(join(d, 'logs/app.log'), 'a'), c = spawn(process.execPath, ['s.js'], { cwd: d, stdio: ['ignore', fd, fd] }); try {
    await new Promise(r => setTimeout(r, 700)); const r = radar({ home: h }), x = await r.scan([], true), a = x.list.find(p => p.path === d); assert.ok(a?.on, JSON.stringify(x).slice(0, 800)); assert.ok(a.git.dirty >= 2); assert.equal(a.git.branch, 'main'); assert.equal(a.ports[0].title, 'Mon atelier'); assert.equal(a.errs, 1); assert.equal(a.logs[0].name, 'logs/app.log')
    const g = await r.log(a.logs[0].id); assert.ok(g.lines.some(l => /token=•••/.test(l))); await assert.rejects(r.log('/etc/passwd'), /plus suivi/)
  } finally { c.kill() }
})
test('radar : la bonne version est reconnue entre deux copies et GitHub', async () => {
  const h = base(), G = (d, ...a) => execFileSync('git', ['-c', 'user.name=a', '-c', 'user.email=a@b.fr', ...a], { cwd: d, stdio: 'pipe' }).toString().trim(), A = join(h, 'a'), B = join(h, 'b'), O = join(h, 'o.git')
  mkdirSync(O); G(O, 'init', '-q', '--bare', '-b', 'main'); G(h, 'clone', '-q', O, 'a'); G(A, 'checkout', '-q', '-b', 'main'); writeFileSync(join(A, 'é 1.txt'), '1'); G(A, 'add', '.'); G(A, 'commit', '-qm', 'un'); G(A, 'push', '-q', '-u', 'origin', 'main'); G(h, 'clone', '-q', O, 'b')
  let r = await remote(B); assert.equal(r.whole, true); assert.equal(r.branch, 'ok'); writeFileSync(join(A, 'é 1.txt'), '2'); const g = await gitOf(A); assert.equal(g.files[0].f, 'é 1.txt'); assert.equal(g.dirty, 1); assert.equal(g.sha.length, 40); assert.equal(g.store, join(A, '.git'))
  G(A, 'commit', '-qam', 'deux'); G(A, 'push', '-q'); r = await remote(B); assert.equal(r.unseen, true); assert.equal(r.whole, false); G(B, 'fetch', '-q'); r = await remote(B); assert.equal(r.less, 1); assert.equal((await gitOf(B)).behind, 1); G(h, 'init', '-q', 'sans'); await assert.rejects(remote(join(h, 'sans')), /historique/)
  mkdirSync(join(h, 'nu/src'), { recursive: true }); writeFileSync(join(h, 'nu/src/x.py'), ''); assert.equal(newest(join(h, 'nu')).f, 'src/x.py')
  const F = (path, last, x = {}) => ({ path, name: path, on: false, procs: [], docker: [], ports: [], logs: [], errs: 0, terminal: false, git: { branch: 'main', dirty: 0, ahead: 0, behind: 0, last, repo: 'moi/site', ...x } }), old = F('/u/old', '2026-12-01T00:00:00.000Z'), neuf = F('/u/neuf', '2026-12-20T00:00:00.000Z', { repo: 'Moi/Site' }), autre = F('/u/autre', '2027-01-01T00:00:00.000Z', { repo: 'moi/autre' }), l = [old, autre, neuf]
  assert.deepEqual(copiesOf(old, l).map(x => x.path), ['/u/neuf', '/u/old']); assert.equal(verdict(old, l).lvl, 'bad'); assert.match(verdict(old, l).why, /\/u\/neuf a changé 19 jours après/); assert.equal(verdict(neuf, l).lvl, 'none'); assert.equal(verdict({ ...old, git: { ...old.git, branch: 'essai' } }, l).lvl, 'warn'); const R = { at: '', main: 'main', whole: true, unseen: false, less: 0, more: 0, branch: 'ok' }
  assert.equal(verdict(neuf, l, R).lvl, 'ok'); assert.equal(verdict(neuf, l, { ...R, whole: false, unseen: true }).lvl, 'bad'); assert.match(verdict(neuf, l, { ...R, whole: false, less: 3 }).t, /3 commits de retard/); assert.equal(verdict({ ...autre, git: null }, l).lvl, 'none')
})
test('radar : le logo est trouvé, même dans un sous-projet', () => {
  const h = base(), P = (f, n = 100) => { mkdirSync(join(h, f, '..'), { recursive: true }); writeFileSync(join(h, f), 'x'.repeat(n)) }; P('a/public/favicon.ico'); P('a/public/icon-512.png', 9000); assert.equal(logoIn(join(h, 'a')).f, 'public/icon-512.png'); P('a/public/mon.png'); writeFileSync(join(h, 'a/public/manifest.json'), '{"icons":[{"src":"/mon.png","sizes":"512x512"},{"src":"https://x/y.png","sizes":"900x900"}]}'); assert.equal(logoIn(join(h, 'a')).f, 'public/mon.png')
  P('b/bureau/web/src/app/icon.png'); P('b/bureau/web/package.json'); assert.equal(logoIn(join(h, 'b')).f, 'bureau/web/src/app/icon.png'); mkdirSync(join(h, 'c')); assert.equal(logoIn(join(h, 'c')), null)
})
