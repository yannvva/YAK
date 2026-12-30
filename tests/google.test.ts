import test from 'node:test'
import assert from 'node:assert/strict'
import { chances, places, scSites, scView } from '../src/lib/gsc.ts'
import { googleClient } from '../src/lib/google.ts'
import { fileWords, wantsFile } from '../src/lib/folders.ts'
test('Search Console : sites validés, jours complets, comparaison', async () => {
  const now = Date.parse('2026-12-30T10:00:00Z'), ask: any[] = [], get = async (u: string, _t: string, b?: any) => { ask.push([u, b]); if (u.endsWith('/sites')) return { siteEntry: [{ siteUrl: 'https://b.fr/', permissionLevel: 'siteOwner' }, { siteUrl: 'sc-domain:a.fr', permissionLevel: 'siteOwner' }, { siteUrl: 'https://x.fr/', permissionLevel: 'siteUnverifiedUser' }] }; if (u.endsWith('/sitemaps')) throw new Error('403'); if (!b.dimensions.length) return { rows: [{ clicks: b.endDate > '2026-12-20' ? 10 : 5, impressions: 100, ctr: .1, position: 4 }] }; return b.dimensions[0] === 'date' ? { rows: [{ keys: ['2026-12-26'], clicks: 3, impressions: 9 }] } : {} }
  assert.deepEqual(await scSites('t', get), ['sc-domain:a.fr', 'https://b.fr/']); const v = await scView('sc-domain:a.fr', 7, 't', get, now); assert.equal(v.days.length, 7); assert.equal(v.days[0].k, '2026-12-21'); assert.equal(v.days.at(-1)!.k, '2026-12-27'); assert.equal(v.days[5].clicks, 3); assert.equal(v.sum.clicks, 10); assert.equal(v.was.clicks, 5); assert.deepEqual(v.maps, []); assert.ok(ask.some(x => x[0].includes('sc-domain%3Aa.fr')))
  assert.deepEqual(chances([{ k: 'a', clicks: 1, shown: 100, rate: 0, pos: 1 }, { k: 'b', clicks: 1, shown: 100, rate: 0, pos: 8 }]).map(x => x.k), ['b'])
})
test('fiches Google : une fiche reste lisible sans ses chiffres', async () => {
  const l = await places('t', async u => { if (u.includes('accounts?')) return { accounts: [{ name: 'accounts/1' }] }; if (u.includes('/locations?')) return { locations: [{ name: 'locations/9', title: 'DCR', storefrontAddress: { addressLines: ['1 rue X'], postalCode: '62100', locality: 'Calais' } }] }; throw new Error('403') }); assert.equal(l[0].address, '1 rue X, 62100 Calais'); assert.equal(l[0].stats, undefined)
})
test('client Google : fichier ou texte collé', () => {
  assert.deepEqual(googleClient('{"installed":{"client_id":"1-a.apps.googleusercontent.com","client_secret":"GOCSPX-z"}}'), { id: '1-a.apps.googleusercontent.com', secret: 'GOCSPX-z', desktop: true }); assert.equal(googleClient('{"web":{"client_id":"1-a.apps.googleusercontent.com"}}')!.desktop, false); assert.equal(googleClient('n’importe quoi'), null)
})
test('dossiers : mots utiles pour retrouver un fichier', () => { assert.deepEqual(fileWords('Résume le fichier CCTP mairie de Marck'), ['resume', 'cctp', 'mairie', 'marck'].filter(w => w !== 'resume')); assert.ok(wantsFile('ouvre le PDF')); assert.ok(!wantsFile('combien ai-je gagné ?')) })
