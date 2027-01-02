import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { accessIn, links, rulesOf } from '../lanceur/liens.mjs'
const S = (t, o) => [...new Set(accessIn(t, o).map(x => `${x.op} ${x.t}`))].sort()
test('liens : écriture web de Firestore', () => {
  assert.deepEqual(S(`// setDoc(doc(db,'faux','1'))
import { doc } from 'firebase/firestore'
const POSTS = 'posts'
await setDoc(doc(db, 'users', uid), x); await addDoc(collection(db, POSTS), y)
const userRef = doc(db, 'users', uid, 'favorites', id); await deleteDoc(userRef)
const q = query(collection(db, 'listings'), where('a','==',1)); const s = await getDocs(q)
batch.update(doc(db, 'notifications', n), {}); await updateDoc(inconnu, {})`), ['a posts', 'm *', 'm notifications', 'm users', 'r listings', 's users/favorites'])
  assert.deepEqual(S("const refDe = (id) => doc(db, 'carnet', id)\nawait updateDoc(refDe(3), {})"), ['m carnet'])
  assert.deepEqual(S("const s = await getDocs(collection(db, 'vieux')); for (const d of s.docs) await deleteDoc(d.ref)"), ['r vieux', 's vieux'])
  assert.deepEqual(S("function refDe(a) {\n  return doc(db, 'abonnes', a)\n}\nconst r = refDe(1); await setDoc(r, {}); await deleteDoc(r)"), ['m abonnes', 's abonnes'])
  assert.deepEqual(S("batch.update(doc(db, 'seul', 1), {})"), ['m seul'])
  assert.deepEqual(S("const m = new Map(); m.set('a', 1); t.delete(x); array.update(1)"), [])
})
test('liens : serveur, Python, Supabase, SQL', () => {
  assert.deepEqual(S("await db.collection('users').doc(id).set({}); const l = await db.collection('logs').where('a','==',1).get(); await admin.firestore().collection('jobs').add({})"), ['a jobs', 'm users', 'r logs'])
  assert.deepEqual(S(`COL = "blog_posts"
def doc(db, doc_id): pass
# db.collection("non").add({})
ref = db.collection(COL).document(i)
ref.update({"a": 1})
batch.set(db.collection("chunks").document(), d)
for s in db.collection("museums").stream(): pass
db.collection(nom_choisi).document(k).delete()`, { py: true }), ['m blog_posts', 'm chunks', 'r museums', 's *'])
  assert.deepEqual(S("supabase.from('orders').insert(x); supabase.from('items').select('*'); Array.from('x').map(y)", { fire: false, supa: true }), ['a orders', 'r items'])
  assert.deepEqual(S("sql`insert into carts (a) values (1)`; q('UPDATE users SET a = 1'); q('select a, b from items where x'); q('delete from old')", { fire: false, sql: true }), ['a carts', 'm users', 'r items', 's old'])
})
test('liens : références passées de main en main, en Python', () => {
  assert.deepEqual(S(`from firebase_admin import firestore
col = db.collection("liaisons")
batch.set(col.document(f"{a}_{b}"), {})
def lire(collection: str = "tout"):
    return list(db.collection(collection).stream())
def change(ref, patch):
    ref.update(patch)
x = col.document(i)
x.delete()
d.update({"a": 1})`, { py: true }), ['m *', 'm liaisons', 'r *', 's liaisons'])
})
test('liens : règles ouvertes', () => { const r = rulesOf("service cloud.firestore { match /databases/{database}/documents { // allow write: if true;\n match /avis/{id} { allow read: if true; allow create, update: if true; } match /users/{u} { allow write: if request.auth != null; match /p/{x} { allow read; } } } }"); assert.deepEqual(r.open, [{ t: 'avis', w: false, ops: ['read'] }, { t: 'avis', w: true, ops: ['create', 'update'] }, { t: 'users/p', w: false, ops: ['read'] }]) })
test('liens : deux projets sur la même base, auteurs, travail pas envoyé, nouvel accès', async () => {
  const home = mkdtempSync(join(tmpdir(), 'liens-')), A = join(home, 'site'), B = join(home, 'outil'), g = (d, who, ...a) => execFileSync('git', ['-c', `user.name=${who}`, '-c', 'user.email=a@b.fr', ...a], { cwd: d })
  for (const d of [A, B]) mkdirSync(join(d, 'src'), { recursive: true }); writeFileSync(join(A, 'src/a.js'), "await setDoc(doc(db, 'users', 1), {})"); writeFileSync(join(B, 'src/b.js'), "const x = await getDocs(collection(db, 'users')); fetch('https://site.fr/api/go')")
  g(A, 'Zoe', 'init', '-q'); g(A, 'Zoe', 'add', '.'); g(A, 'Zoe', 'commit', '-qm', 'écrit users'); writeFileSync(join(A, 'src/a.js'), "await setDoc(doc(db, 'users', 1), {}); await deleteDoc(doc(db, 'logs', 2))"); g(A, 'Max', 'commit', '-qam', 'efface logs'); writeFileSync(join(A, 'src/c.js'), "await addDoc(collection(db, 'avis'), {})")
  const L = links({ file: join(home, 'n.json'), within: async d => ({ found: [{ kind: 'base', engine: 'firestore', ref: 'demo-1', name: 'demo-1', file: join(d, '.env'), admin: d === A, cfg: { sa: 'SECRET' } }] }) }), l = [{ path: A, name: 'site' }, { path: B, name: 'outil' }]
  const r = await L.scan(l, { hosts: ['site.fr'] }), [a, b] = r.apps; assert.deepEqual(a.use.map(u => [u.base, u.t, u.n.a, u.n.m, u.n.s]).sort(), [['firestore|demo-1', 'avis', 1, 0, 0], ['firestore|demo-1', 'logs', 0, 0, 1], ['firestore|demo-1', 'users', 0, 1, 0]]); assert.deepEqual(a.log.map(x => [x.who, x.w, x.sent]), [['Max', true, false], ['Zoe', true, false]]); assert.equal(a.dirty[0].f, 'src/c.js'); assert.ok(a.dirty[0].fresh && a.dirty[0].w)
  assert.equal(b.use[0].n.r, 1); assert.equal(b.calls[0].h, 'site.fr'); assert.ok(b.nogit); assert.equal(r.news.length, 0); assert.ok(!JSON.stringify(r).includes('SECRET'))
  writeFileSync(join(B, 'src/b.js'), "await updateDoc(doc(db, 'users', 1), {})"); const r2 = await L.scan(l, { hosts: ['site.fr'], fresh: true }); assert.deepEqual(r2.news.map(x => [x.path, x.t, x.w]), [[B, 'users', true]])
})
