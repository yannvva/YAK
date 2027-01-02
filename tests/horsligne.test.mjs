import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import vm from 'node:vm'
/** Charge sw.js avec un faux navigateur */
function sw() {
  const kept = new Map(), on = {}, key = r => typeof r === 'string' ? new URL(r, 'https://y.fr').href : r.url, c = { match: async r => kept.get(key(r)), put: async (r, v) => { kept.set(key(r), v) }, delete: async r => kept.delete(key(r)), keys: async () => [...kept.keys()].map(url => ({ url })) }
  vm.runInNewContext(readFileSync(new URL('../public/sw.js', import.meta.url), 'utf8'), { self: { addEventListener: (k, f) => { on[k] = f }, skipWaiting() {}, clients: { claim() {} } }, caches: { open: async () => c, keys: async () => [], delete: async () => {} }, location: { origin: 'https://y.fr' }, URL, Promise, setTimeout, Math, fetch: async r => ({ ok: true, from: r.url, clone() { return this } }) })
  return { kept, async ask(path, mode) { let p; on.fetch({ request: { url: 'https://y.fr' + path, method: 'GET', mode }, respondWith: x => { p = x } }); const r = await p; await new Promise(x => setImmediate(x)); return r } }
}
test('hors ligne : tous les fichiers d’une version restent gardés, ceux du démarrage compris', async () => {
  const s = sw(); for (let i = 0; i < 250; i++) await s.ask(`/assets/f${i}.js`); assert.ok(s.kept.has('https://y.fr/assets/f0.js')); assert.equal(s.kept.size, 250)
})
test('hors ligne : une image ouverte seule ne remplace pas la page de YAK', async () => {
  const s = sw(); await s.ask('/', 'navigate'); await s.ask('/icone-192.png', 'navigate'); assert.equal(s.kept.get('https://y.fr/').from, 'https://y.fr/')
})
