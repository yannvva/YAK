import test from 'node:test'
import assert from 'node:assert/strict'
import { icon } from '../lanceur/lanceur.mjs'
import { listed, sniff } from '../lanceur/icone.mjs'
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64'), SVG = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"/>'
const pub = async () => [{ address: '93.184.216.34' }]
const net = pages => { const seen = []; const get = async u => { seen.push(u); const x = pages[u]; if (!x) return new Response('Non', { status: 404 }); if (x.to) return new Response(null, { status: 301, headers: { location: x.to } }); return new Response(x.body, { headers: { 'content-type': x.type ?? 'text/html' } }) }; get.seen = seen; return get }
test('icône : la plus nette d’abord, jamais la version sombre', () => {
  const r = listed('<link rel="icon" href="/f16.png" sizes="16x16"><link rel="icon" media="(prefers-color-scheme: dark)" href="/noir.svg"><link href=\'/a.png\' rel=apple-touch-icon><link rel="shortcut icon" href="f.ico?a=1&amp;b=2"><!-- <link rel="icon" href="/vieux.svg"> --><link rel="manifest" href="/m.json"><link rel="mask-icon" href="/mask.svg">', 'https://x.fr/')
  assert.deepEqual(r.icons.map(x => x.url), ['https://x.fr/a.png', 'https://x.fr/f.ico?a=1&b=2', 'https://x.fr/f16.png']); assert.equal(r.manifest, 'https://x.fr/m.json')
})
test('icône : reconnue par son contenu, pas par le type annoncé', () => { assert.equal(sniff(PNG), 'image/png'); assert.equal(sniff(Buffer.from('<?xml version="1.0"?>\n' + SVG)), 'image/svg+xml'); assert.equal(sniff(Buffer.from('<!doctype html><svg></svg>')), ''); assert.equal(sniff(Buffer.from([0, 0, 1, 0, 1])), 'image/x-icon') })
test('icône : suit la redirection, lit le manifeste, écarte une page servie à la place d’une image', async () => {
  const get = net({ 'https://x.fr/': { to: 'https://www.x.fr/' }, 'https://www.x.fr/': { body: '<link rel="manifest" href="/m.json"><link rel="icon" href="/faux.png" sizes="600x600">' }, 'https://www.x.fr/m.json': { body: JSON.stringify({ icons: [{ src: 'i/192.png', sizes: '192x192' }, { src: 'i/m.png', sizes: '512x512', purpose: 'maskable' }] }) }, 'https://www.x.fr/faux.png': { body: '<html>accueil</html>', type: 'image/png' }, 'https://www.x.fr/i/192.png': { body: PNG, type: 'image/png' } })
  const r = await icon({ url: 'https://x.fr' }, get, pub); assert.equal(r.from, 'https://www.x.fr/i/192.png'); assert.equal(r.data, PNG.toString('base64'))
})
test('icône : icône écrite dans la page, puis favicon.ico à défaut', async () => {
  assert.equal((await icon({ url: 'https://x.fr' }, net({ 'https://x.fr/': { body: `<link rel="icon" href="data:image/svg+xml,${encodeURIComponent(SVG)}">` } }), pub)).type, 'image/svg+xml')
  assert.equal((await icon({ url: 'https://x.fr/boutique' }, net({ 'https://x.fr/favicon.ico': { body: Buffer.from([0, 0, 1, 0, 1, 0]) } }), pub)).from, 'https://x.fr/favicon.ico')
  await assert.rejects(icon({ url: 'https://x.fr' }, net({}), pub), /pas d’icône/)
})
test('icône : robots.txt respecté et réseau local refusé', async () => {
  const get = net({ 'https://x.fr/robots.txt': { body: 'User-agent: *\nDisallow: /', type: 'text/plain' }, 'https://x.fr/': { body: '<link rel="icon" href="/a.png">' }, 'https://x.fr/favicon.ico': { body: PNG } })
  await icon({ url: 'https://x.fr' }, get, pub); assert.ok(!get.seen.includes('https://x.fr/'))
  await assert.rejects(icon({ url: 'https://interne.fr' }, net({}), async () => [{ address: '192.168.1.1' }]), /publiques/); await assert.rejects(icon({ url: 'http://localhost:80' }, net({}), pub), /publiques/)
})
