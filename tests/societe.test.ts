import test from 'node:test'
import assert from 'node:assert/strict'
import { companyOfSite, findCompany, isLink, nameInLink, sirenIn, sirensOf } from '../src/lib/company.ts'
import { page } from '../lanceur/lanceur.mjs'
const P = (html: string) => page({ url: 'https://boutique.fr/' }, (async (u: string) => /robots/.test(u) ? new Response('', { status: 404 }) : new Response(html, { headers: { 'content-type': 'text/html' } })) as never, (async () => [{ address: '93.184.216.34' }]) as never, (async () => null) as never)
test('société : SIREN de l’éditeur, jamais celui de l’hébergeur', () => {
  assert.deepEqual(sirensOf('Éditeur : Danone SA, RCS Paris 552 032 534. Hébergeur : OVH, RCS Lille 424 761 419.'), ['552032534'])
  assert.deepEqual(sirensOf('Le site est hébergé par la société X, SIREN 552 032 534'), []); assert.deepEqual(sirensOf('Appelez le 552 032 534'), []); assert.deepEqual(sirensOf('TVA FR 27 552032534'), ['552032534'])
})
test('société : un site est lu jusqu’aux mentions légales du pied de page', async () => {
  const pages: Record<string, string> = { 'https://boutique.fr/': '<html><title>Boutique</title><body><h1>Bienvenue</h1><p>Nos produits</p><footer><a href="/pages/infos-legales">Mentions légales</a></footer></body></html>', 'https://boutique.fr/pages/infos-legales': '<html><body><main><p>Société éditrice : Danone, SIRET 552 032 534 00646</p></main></body></html>' }, seen: string[] = []
  const read = async (u: string) => { seen.push(u); if (!pages[u]) throw new Error('404'); const x = await P(pages[u]) as never as { url: string; title: string; text: string; foot: string; links: { url: string; text: string }[] }; return x }
  assert.deepEqual(await companyOfSite('boutique.fr', read), { siren: '552032534', site: 'https://boutique.fr' }); assert.equal(seen[1], 'https://boutique.fr/pages/infos-legales')
  pages['https://boutique.fr/pages/infos-legales'] = '<p>rien</p>'; assert.deepEqual(await companyOfSite('https://boutique.fr/', read), { name: 'boutique', site: 'https://boutique.fr' })
})
test('société : numéro écrit dans le pied de page', async () => { const x = await P('<body><main><p>Accueil</p></main><footer>Danone, SIREN 552 032 534</footer></body>') as never; assert.deepEqual(await companyOfSite('boutique.fr', async () => x), { siren: '552032534', site: 'https://boutique.fr' }) })
test('société : liens reconnus, avec ou sans numéro', async () => {
  assert.ok(isLink('rytu.fr') && isLink('https://www.plele.fr/evenements') && !isLink('DCR Design') && !isLink('S.A.R.L Martin')); assert.equal(sirenIn('https://www.pappers.fr/entreprise/danone-552032534'), '552032534')
  assert.equal(nameInLink('https://www.pappers.fr/recherche?q=dcr+design'), 'dcr design'); assert.equal(nameInLink('https://www.societe.com/societe/atelier-dupont.html'), 'atelier dupont')
  let q = ''; const f = (async (u: string) => { q = new URL(u).searchParams.get('q')!; return new Response('{"results":[]}') }) as never; await findCompany('https://www.pappers.fr/recherche?q=dcr+design', f); assert.equal(q, 'dcr design')
})
