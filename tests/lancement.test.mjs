import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { script, write } from '../lanceur/scripts.mjs'
import { launch, runOf, stop } from '../lanceur/lanceur.mjs'
const base = () => realpathSync(mkdtempSync(join(tmpdir(), 'yak-'))), wait = async (f, n = 100) => { for (let i = 0; i < n; i++) { if (f()) return true; await new Promise(r => setTimeout(r, 100)) } return false }
test('lancement : un projet présent démarre, son adresse est lue, puis il s’arrête', { skip: process.platform === 'win32' }, async () => {
  const h = base(), d = join(h, "l'atelier $(touch pirate)"); mkdirSync(join(d, 'node_modules'), { recursive: true }); writeFileSync(join(d, 'package.json'), JSON.stringify({ scripts: { dev: 'node s.js', build: 'x' } })); writeFileSync(join(d, 's.js'), "require('http').createServer((q,r)=>r.end('ok')).listen(0,'127.0.0.1',function(){console.log('Local: http://127.0.0.1:'+this.address().port+'/')})")
  const r = launch({ id: 'a', name: 'Mon Projet "x"; rm -rf', path: d }, join(h, 'lanceurs'), h); assert.ok(existsSync(r.log ? join(h, 'lanceurs') : h)); assert.ok(await wait(() => runOf(d).url), runOf(d).log.join('\n')); const x = runOf(d); assert.equal(x.running, true); assert.match(x.step, /Démarrage : dev/); assert.equal(await (await fetch(x.url)).text(), 'ok'); assert.ok(!existsSync(join(d, 'pirate')) && !existsSync(join(h, 'pirate')))
  stop(d); assert.ok(await wait(() => !runOf(d).running)); await assert.rejects(fetch(x.url)); assert.ok(x.file.endsWith('.command')); execFileSync('/bin/bash', ['-n', x.file])
})
test('lancement : dossier absent sans dépôt, l’explication est claire', { skip: process.platform === 'win32' }, async () => { const h = base(), d = join(h, 'rien'); launch({ id: 'b', name: 'B', path: d }, join(h, 'l'), h); assert.ok(await wait(() => !runOf(d).running)); assert.equal(runOf(d).code, 1); assert.match(runOf(d).step, /aucun dépôt GitHub/); assert.ok(!existsSync(d)) })
test('fichier de lancement : rien d’étranger n’y entre', () => {
  const h = base(); for (const p of [{ path: 'rel' }, { path: '/etc/yak-neuf' }, { path: join(h, '.ssh') }, { path: join(h, 'Library/x') }, { path: join(h, 'a\nb') }, { path: join(h, 'a'), repo: 'a/b;rm' }, { path: join(h, 'a'), repo: 'a/..' }, { path: join(h, 'a'), repo: '--upload/x y' }, { path: join(h, 'a'), run: '-x' }, { path: join(h, 'a'), run: 'a b' }]) assert.throws(() => script(p, h), undefined, JSON.stringify(p))
  const t = script({ name: 'X\nrm -rf ~', path: join(h, 'neuf'), repo: 'moi/site' }, h); assert.ok(!/^rm /m.test(t)); assert.match(t, /DEPOT='moi\/site'/); const f = write({ name: '../../Évasion', path: join(h, 'neuf') }, h, join(h, 'l')); assert.ok(f.startsWith(join(h, 'l') + '/')); assert.match(readFileSync(f, 'utf8'), /^#!\/bin\/bash/)
})
