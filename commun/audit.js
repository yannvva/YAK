// Diagnostic complet d'un site : sécurité, présence sur Google, vitesse, e-mails et liens. Une fois par jour suffit.
// Lecture seule, sur des pages publiques, avec moins de cinquante demandes.
import tls from 'node:tls'
import { resolveMx, resolveTxt } from 'node:dns/promises'
import { head, publicUrl, rootDomain, visit } from './check.js'

/** Certificat vu comme un navigateur : valide ou non, par qui, et protocole */
export const certOf = host => new Promise(done => {
  const s = tls.connect({ host, port: 443, servername: host, rejectUnauthorized: false, timeout: 10_000 }, () => { const c = s.getPeerCertificate(), o = c?.issuer?.O; done({ ok: s.authorized, why: s.authorized ? '' : String(s.authorizationError?.code ?? s.authorizationError ?? ''), by: Array.isArray(o) ? o[0] : o, proto: s.getProtocol() }); s.destroy() })
  s.on('error', () => done(null)); s.on('timeout', () => { s.destroy(); done(null) })
})
const code = n => { try { return String.fromCodePoint(n) } catch { return '' } }
const text = s => s.replace(/&#x([\da-f]{1,6});/gi, (_, h) => code(parseInt(h, 16))).replace(/&#(\d{1,7});/g, (_, n) => code(+n)).replace(/&rsquo;|&apos;/g, '’').replace(/&eacute;/g, 'é').replace(/&egrave;/g, 'è').replace(/&agrave;/g, 'à').replace(/&ecirc;/g, 'ê').replace(/&ccedil;/g, 'ç').replace(/&(?:laquo|raquo|ndash|mdash|hellip|middot);/g, '·').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim()
const attrs = t => Object.fromEntries([...t.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)].map(m => [m[1].toLowerCase(), text(m[2] ?? m[3] ?? m[4] ?? '')]))
const tags = (h, n) => [...h.matchAll(new RegExp(`<${n}\\b[^>]*>`, 'gi'))].map(m => attrs(m[0]))
/** Ce que Google et les réseaux lisent dans la page, sans exécuter le JavaScript */
export function readPage(html) {
  const h = html.replace(/<!--[\s\S]*?-->/g, ''), bare = h.replace(/<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1>/gi, ' '), meta = tags(h, 'meta'), m = k => meta.find(x => (x.name ?? x.property ?? '').toLowerCase() === k)?.content ?? '', link = r => tags(h, 'link').find(x => (x.rel ?? '').toLowerCase().split(/\s+/).includes(r))?.href ?? ''
  return { title: text(h.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1] ?? ''), desc: m('description'), robots: `${m('robots')} ${m('googlebot')}`.toLowerCase(), image: m('og:image'), view: m('viewport'), lang: tags(h, 'html')[0]?.lang ?? '', canon: link('canonical'), h1: (bare.match(/<h1\b/gi) ?? []).length, words: text(bare.replace(/<[^>]+>/g, ' ')).split(' ').filter(Boolean).length, links: tags(bare, 'a').map(x => x.href ?? ''), mixed: [...tags(h, 'img').map(x => x.src), ...tags(h, 'script').map(x => x.src), ...tags(h, 'iframe').map(x => x.src), ...tags(h, 'link').filter(x => /stylesheet/i.test(x.rel ?? '')).map(x => x.href)].filter(u => /^http:\/\//i.test(u ?? '')) }
}
/** robots.txt : le site entier est-il fermé à Google ? */
export function blocksAll(txt) {
  const groups = []; let g = null, was = ''
  for (const raw of txt.split(/\r?\n/)) { const m = raw.replace(/#.*/, '').match(/^\s*(user-agent|allow|disallow)\s*:\s*(.*?)\s*$/i); if (!m) continue; const k = m[1].toLowerCase(); if (k === 'user-agent') { if (was !== 'user-agent') groups.push(g = { who: [], no: false, yes: false }); g.who.push(m[2].toLowerCase()) } else if (g) { if (k === 'disallow' && /^\/\*?$/.test(m[2])) g.no = true; if (k === 'allow' && /^\/\*?\$?$/.test(m[2])) g.yes = true } was = k }
  const on = groups.filter(x => x.who.includes('googlebot')), l = on.length ? on : groups.filter(x => x.who.includes('*')); return l.some(x => x.no) && !l.some(x => x.yes)
}
/** Échantillon réparti, décalé chaque jour : en quelques semaines, toutes les pages sont passées en revue */
const spread = (l, n, turn = 0) => l.length <= n ? l : Array.from({ length: n }, (_, i) => l[(Math.floor(i * l.length / n) + turn) % l.length])
/** Pages trouvées en erreur la dernière fois : elles sont toujours revues, sinon un défaut semblerait corrigé par hasard */
export const suspects = a => [...new Set((a?.items ?? []).flatMap(x => x.u ?? []))].slice(0, 20)
const ill = x => x.l === 'bad' || x.l === 'warn'
/** Compare avec le diagnostic d'avant : ce qui vient d'apparaître, depuis quand, et ce qui est corrigé */
export function evolve(was, a) {
  if (!was) return { ...a, items: a.items.map(x => ill(x) ? { ...x, s: a.at } : x) }
  const old = new Map(was.items.map(x => [x.id, x])), now = new Map(a.items.map(x => [x.id, x])), fresh = Date.parse(a.at) - 7 * 864e5
  const items = a.items.map(x => { if (!ill(x)) return x; const o = old.get(x.id), had = o && ill(o), s = had ? o.s ?? was.at : a.at; return { ...x, s, ...((had ? o.n : true) && Date.parse(s) > fresh && { n: true }) } })
  const fixed = [...(was.fixed ?? []).filter(x => Date.parse(x.at) > fresh), ...was.items.filter(ill).map(x => ({ id: x.id, t: x.t, at: a.at }))].filter((x, i, l) => { const y = now.get(x.id); return (!y || !ill(y)) && l.findIndex(z => z.id === x.id) === i })
  return { ...a, items, ...(fixed.length && { fixed }) }
}
async function each(l, n, f) { const q = [...l.entries()], out = []; await Promise.all(Array.from({ length: n }, async () => { for (let x = q.shift(); x; x = q.shift()) out[x[0]] = await f(x[1]) })); return out }
const dead = s => s === 404 || s === 410 || s >= 500
const pathOf = u => { try { const x = new URL(u); return x.pathname + x.search } catch { return u } }
const some = (l, n = 4) => l.slice(0, n).join(', ') + (l.length > n ? ` et ${l.length - n} autre${l.length - n > 1 ? 's' : ''}` : '')

/** Rend { at, items, info }. Chaque point : id, famille g, niveau l (bad, warn, info, ok), constat t, détail d, correction h. */
export async function audit(url, { get = visit, cert = certOf, mx = resolveMx, txt = resolveTxt, now = new Date(), again = [] } = {}) {
  const u0 = publicUrl(url); if (!u0) throw new Error('Adresse de site non reconnue')
  const load = async (u, max = 0, ms = 12_000) => { try { const r = await get(u, AbortSignal.timeout(ms)), body = max ? await head(r, max) : (await r.body?.cancel(), ''); return { url: r.url || String(u), status: r.status, h: r.headers, body } } catch { return null } }
  const t0 = Date.now(), home = await load(u0.href, 2_000_000, 20_000); if (!home) throw new Error('Le site ne répond pas : diagnostic impossible')
  if (home.status >= 400) throw new Error([401, 403, 429].includes(home.status) ? 'Le site refuse la lecture automatique : diagnostic impossible' : `Le site répond par une erreur ${home.status} : diagnostic impossible`)
  const load1 = Date.now() - t0, end = new URL(home.url), host = end.hostname, root = rootDomain(host), base = end.origin, p = readPage(home.body), H = k => home.h.get(k) ?? '', items = [], add = (id, g, l, t, d = '', h = '', u) => items.push({ id, g, l, t, ...(d && { d }), ...(h && { h }), ...(u?.length && { u: u.slice(0, 20) }) }), turn = Math.floor(now / 864e5)
  const raw = p.words < 60 ? 'Vu dans la page d’origine : ton site l’ajoute peut-être ensuite en JavaScript, ce que WhatsApp, LinkedIn et la plupart des IA ne lisent pas.' : '', plural = `${p.words} mot${p.words > 1 ? 's' : ''}`
  const twin = host === root ? 'www.' + root : host === 'www.' + root ? root : ''
  const [c, plain, other, rob, lost, git, env, mail, spf, dmarc] = await Promise.all([end.protocol === 'https:' ? cert(host) : null, load(`http://${host}/`), twin ? load(`https://${twin}/`) : null, load(base + '/robots.txt', 200_000), load(`${base}/yak-page-inexistante-${now.getTime().toString(36)}`), load(base + '/.git/HEAD', 300), load(base + '/.env', 2000), mx(root).catch(() => []), txt(root).catch(() => []), txt('_dmarc.' + root).catch(() => [])])

  // Sécurité
  if (end.protocol !== 'https:') add('https', 'securite', 'bad', 'Le site s’ouvre sans connexion sécurisée', '', 'Active le certificat HTTPS chez ton hébergeur, puis redirige tout vers https.')
  else {
    if (c && !c.ok) add('cert', 'securite', 'bad', 'Certificat refusé par les navigateurs', c.why, 'Renouvelle ou réinstalle le certificat chez ton hébergeur, en couvrant ce nom exact.'); else if (c) add('cert', 'securite', 'ok', 'Certificat valide', [c.by, c.proto].filter(Boolean).join(', '))
    if (plain) { const safe = plain.url.startsWith('https:'); add('redir', 'securite', safe ? 'ok' : 'warn', safe ? 'http redirige vers https' : 'L’adresse http ne redirige pas vers https', '', safe ? '' : 'Force la redirection permanente (301) de http vers https chez ton hébergeur.') }
    add('hsts', 'securite', H('strict-transport-security') ? 'ok' : 'warn', H('strict-transport-security') ? 'HTTPS imposé aux visiteurs (HSTS)' : 'HTTPS n’est pas imposé aux visiteurs (HSTS absent)', '', H('strict-transport-security') ? '' : 'Ajoute l’en-tête « Strict-Transport-Security: max-age=31536000 ».')
  }
  const frame = /frame-ancestors/i.test(H('content-security-policy')) || /deny|sameorigin/i.test(H('x-frame-options'))
  add('cadre', 'securite', frame ? 'ok' : 'warn', frame ? 'Protégé contre l’affichage piégé dans un autre site' : 'Un autre site peut afficher le tien dans un cadre piégé', '', frame ? '' : 'Ajoute l’en-tête « X-Frame-Options: SAMEORIGIN », sauf si ton site doit être intégré ailleurs.')
  const sniff = /nosniff/i.test(H('x-content-type-options')); add('type', 'securite', sniff ? 'ok' : 'info', sniff ? 'Type des fichiers verrouillé' : 'Type des fichiers non verrouillé', '', sniff ? '' : 'Ajoute l’en-tête « X-Content-Type-Options: nosniff ».')
  const csp = !!H('content-security-policy'); add('csp', 'securite', csp ? 'ok' : 'info', csp ? 'Règle de contenu (CSP) en place' : 'Pas de règle de contenu (CSP)', '', csp ? '' : 'Une CSP limite les scripts étrangers. À tester avec « Content-Security-Policy-Report-Only » avant de l’imposer.')
  if (p.mixed.length && end.protocol === 'https:') add('mixte', 'securite', 'warn', `${p.mixed.length} fichier${p.mixed.length > 1 ? 's' : ''} appelé${p.mixed.length > 1 ? 's' : ''} sans https`, some(p.mixed, 2), 'Remplace http:// par https:// dans ces adresses : les navigateurs les bloquent.')
  const html = r => /html/i.test(r?.h.get('content-type') ?? ''), leaks = [git?.status === 200 && /^(ref: refs\/|[0-9a-f]{40}\s*$)/.test(git.body) && '/.git', env?.status === 200 && !html(env) && /^\s*(export\s+)?[A-Z][A-Z0-9_]{2,}\s*=\s*\S/m.test(env.body) && '/.env'].filter(Boolean)
  add('fuite', 'securite', leaks.length ? 'bad' : 'ok', leaks.length ? 'Fichiers privés lisibles par tous' : 'Aucun fichier privé exposé (.env, .git)', leaks.join(', '), leaks.length ? 'Bloque ces fichiers tout de suite, puis change tous les mots de passe et toutes les clés qu’ils contiennent.' : '')

  // Présence sur Google
  const hide = /noindex|none/.test(p.robots) || /noindex|none/i.test(H('x-robots-tag')), shut = rob?.status === 200 && !html(rob) && blocksAll(rob.body)
  add('index', 'google', hide || shut ? 'bad' : 'ok', hide ? 'La page d’accueil demande à Google de l’ignorer (noindex)' : shut ? 'robots.txt ferme tout le site à Google' : 'Google peut lire et afficher le site', '', hide ? 'Retire « noindex » de la balise robots ou de l’en-tête X-Robots-Tag, sauf si c’est voulu.' : shut ? 'Retire « Disallow: / » de robots.txt, sauf si c’est voulu.' : '')
  let maps = rob?.status === 200 && !html(rob) ? [...rob.body.matchAll(/^\s*sitemap\s*:\s*(\S+)/gim)].map(m => m[1]) : [], map = null
  for (const m of [...maps.slice(0, 2), base + '/sitemap.xml']) { const r = await load(m, 3_000_000); if (r?.status === 200 && /<(urlset|sitemapindex)\b/i.test(r.body)) { map = r; break } }
  const locs = b => [...b.matchAll(/<loc>\s*(?:<!\[CDATA\[)?\s*([^<\]\s]+)/gi)].map(m => text(m[1]))
  let urls = map ? locs(map.body) : []; if (map && /<sitemapindex\b/i.test(map.body)) urls = (await each(urls.slice(0, 3), 3, async m => { const r = await load(m, 3_000_000); return r?.status === 200 ? locs(r.body) : [] })).flat()
  const bareHost = h => h.replace(/^www\./, ''), mine = l => [...new Set(l)].filter(x => { const v = publicUrl(x); return v && bareHost(v.hostname) === bareHost(host) })
  if (!map) add('plan', 'google', 'warn', 'Pas de plan du site (sitemap.xml)', '', 'Crée un sitemap.xml, cite-le dans robots.txt et déclare-le dans Search Console.')
  else { const all = mine(urls), l = [...new Set([...again.filter(x => all.includes(x)), ...spread(all, 20, turn)])], st = await each(l, 4, async x => [x, (await load(x))?.status ?? 0]), ko = st.filter(x => dead(x[1])), n = urls.length
    if (!n) add('plan', 'google', 'warn', 'Le plan du site est vide', '', 'Vérifie sa génération : il doit citer les pages à montrer dans Google.')
    else if (ko.length) add('plan', 'google', 'bad', `Le plan du site cite des pages en erreur : ${ko.length} sur ${st.length} testées`, some(ko.map(x => `${pathOf(x[0])} (${x[1]})`)), 'Retire ces adresses du sitemap ou remets ces pages en ligne : Google perd du temps dessus.', ko.map(x => x[0]))
    else add('plan', 'google', 'ok', `Plan du site correct, ${n} page${n > 1 ? 's' : ''} citée${n > 1 ? 's' : ''}`, st.length < n ? `${st.length} pages testées` : '') }
  const tl = p.title.length; add('titre', 'google', !tl ? 'bad' : tl > 65 || tl < 10 ? 'info' : 'ok', !tl ? 'Page d’accueil sans titre' : tl > 65 ? `Titre long (${tl} caractères) : Google risque de le couper` : tl < 10 ? 'Titre très court' : 'Titre de bonne longueur', p.title.slice(0, 140), !tl || tl > 65 || tl < 10 ? 'Vise 30 à 60 caractères, avec le mot que tes clients cherchent au début.' : '')
  const dl = p.desc.length; add('desc', 'google', !dl ? 'warn' : dl > 170 || dl < 50 ? 'info' : 'ok', !dl ? 'Pas de description pour Google' : dl > 170 ? `Description longue (${dl} caractères) : elle sera coupée` : dl < 50 ? 'Description très courte' : 'Description de bonne longueur', p.desc.slice(0, 200) || raw, !dl || dl > 170 || dl < 50 ? 'Écris une phrase de 120 à 155 caractères qui donne envie de cliquer.' : '')
  if (p.words < 60) add('texte', 'google', 'warn', `Presque aucun texte lisible sans JavaScript (${plural})`, '', 'Affiche le contenu principal depuis le serveur (SSR ou pré-rendu) : Google et les IA le liront mieux et plus vite.'); else add('texte', 'google', 'ok', `Texte lisible sans JavaScript (${plural})`)
  if (p.h1 !== 1) add('h1', 'google', p.h1 ? 'info' : p.words < 60 ? 'info' : 'warn', p.h1 ? `${p.h1} titres principaux (h1) sur l’accueil` : 'Pas de titre principal (h1) sur l’accueil', p.h1 ? '' : raw, 'Garde un seul h1, qui dit clairement ce que fait le site.')
  if (p.canon) { let v = null; try { v = new URL(p.canon, end) } catch { /* adresse illisible */ } if (!v || bareHost(v.hostname) !== bareHost(host)) add('canon', 'google', 'bad', 'L’adresse de référence (canonical) désigne un autre site', p.canon.slice(0, 120), 'Corrige la balise canonical : Google risque d’afficher l’autre adresse à ta place.'); else add('canon', 'google', 'ok', 'Adresse de référence (canonical) correcte') } else add('canon', 'google', 'info', 'Pas d’adresse de référence (canonical)', '', 'Ajoute <link rel="canonical"> sur chaque page pour éviter les doublons.')
  if (!p.image) add('partage', 'google', 'warn', 'Pas d’image quand on partage le site', raw, 'Ajoute og:image, 1200 × 630 pixels, pour WhatsApp, LinkedIn et Facebook.'); else add('partage', 'google', 'ok', 'Image de partage présente')
  if (!p.view) add('mobile', 'google', 'bad', 'Page non adaptée au téléphone (viewport absent)', '', 'Ajoute <meta name="viewport" content="width=device-width, initial-scale=1">.')
  if (!p.lang) add('langue', 'google', 'info', 'Langue de la page non indiquée', '', 'Ajoute lang="fr" à la balise html.')
  if (twin) { const same = other && other.status < 400 && bareHost(new URL(other.url).hostname) === bareHost(host), one = same && new URL(other.url).hostname === host; if (!same) add('www', 'google', 'warn', `${twin} ne mène pas au site`, other ? `réponse ${other.status}` : 'pas de réponse', `Ajoute ${twin} chez ton hébergeur et redirige-le vers ${host}.`); else if (!one) add('www', 'google', 'warn', `${twin} et ${host} affichent chacun le site`, '', 'Redirige l’un vers l’autre (301), sinon Google voit deux sites.'); else add('www', 'google', 'ok', `${twin} redirige bien vers ${host}`) }
  if (lost && lost.status < 400) add('404', 'google', 'warn', 'Une page inexistante répond comme si elle existait', `réponse ${lost.status} au lieu de 404`, 'Renvoie le code 404 pour les adresses inconnues : sinon Google enregistre des pages vides.'); else if (lost) add('404', 'google', 'ok', 'Les pages inexistantes renvoient bien une erreur')

  // Vitesse
  const kb = Math.round(Buffer.byteLength(home.body) / 1024), zip = H('content-encoding'); add('poids', 'vitesse', kb > 500 ? 'warn' : 'ok', `Page d’accueil de ${kb} Ko, hors images et scripts`, '', kb > 500 ? 'Allège le HTML : données intégrées, styles en ligne ou listes trop longues.' : '')
  if (zip) add('zip', 'vitesse', 'ok', `Transfert compressé (${zip})`); else if (kb > 15) add('zip', 'vitesse', 'warn', 'Page envoyée sans compression', '', 'Active Brotli ou gzip chez ton hébergeur : la page pèsera trois à cinq fois moins.')
  if (home.url.replace(/\/$/, '') !== u0.href.replace(/\/$/, '')) add('saut', 'vitesse', 'info', 'L’adresse suivie redirige ailleurs', home.url.slice(0, 120), 'Mets l’adresse finale dans la fiche du projet : chaque redirection ralentit l’ouverture.')

  // E-mails du domaine
  const join = l => l.map(x => Array.isArray(x) ? x.join('') : String(x)), s1 = join(spf).filter(x => /^v=spf1\b/i.test(x)), d1 = join(dmarc).find(x => /^v=DMARC1\b/i.test(x))
  if (!mail.length) { add('mx', 'mail', 'info', `Aucune boîte e-mail sur ${root}`, '', s1.length ? '' : 'Si ce domaine n’envoie jamais de mail, publie « v=spf1 -all » pour empêcher les faux expéditeurs.') }
  else {
    add('spf', 'mail', s1.length === 1 && !/\+all/.test(s1[0]) ? 'ok' : 'warn', !s1.length ? 'SPF absent : tes mails peuvent finir en indésirables' : s1.length > 1 ? 'Plusieurs règles SPF : elles s’annulent' : /\+all/.test(s1[0]) ? 'SPF autorise tout le monde à écrire en ton nom' : 'Expéditeurs autorisés déclarés (SPF)', s1[0]?.slice(0, 160) ?? '', s1.length === 1 && !/\+all/.test(s1[0]) ? '' : 'Publie une seule règle SPF, celle que donne ton fournisseur de mail.')
    const pol = d1?.match(/;\s*p\s*=\s*(\w+)/i)?.[1]?.toLowerCase(); add('dmarc', 'mail', !d1 ? 'warn' : pol === 'none' ? 'info' : 'ok', !d1 ? 'DMARC absent : on peut se faire passer pour toi' : pol === 'none' ? 'DMARC observe, sans bloquer les faux mails' : 'Faux mails bloqués (DMARC)', d1?.slice(0, 160) ?? '', !d1 ? `Ajoute un champ TXT « _dmarc.${root} » : v=DMARC1; p=none; rua=mailto:ton-adresse. Passe ensuite à p=quarantine.` : pol === 'none' ? 'Quand tes envois sont bien reconnus, passe à p=quarantine.' : '')
  }

  // Liens de la page d'accueil
  const inner = mine(p.links.flatMap(x => { try { const v = new URL(x, end); v.hash = ''; return /^https?:$/.test(v.protocol) && !/\/(logout|deconnexion|signout)\b/i.test(v.pathname) && v.href !== end.href ? [v.href] : [] } catch { return [] } })), l = [...new Set([...again.filter(x => inner.includes(x)), ...spread(inner, 15, turn)])], st = await each(l, 4, async x => [x, (await load(x))?.status ?? 0]), ko = st.filter(x => dead(x[1]))
  if (ko.length) add('liens', 'liens', 'bad', `${ko.length} lien${ko.length > 1 ? 's' : ''} cassé${ko.length > 1 ? 's' : ''} sur la page d’accueil`, some(ko.map(x => `${pathOf(x[0])} (${x[1]})`)), 'Corrige ou retire ces liens : tes visiteurs tombent sur une erreur.', ko.map(x => x[0])); else if (l.length) add('liens', 'liens', 'ok', `${l.length} lien${l.length > 1 ? 's' : ''} de l’accueil testé${l.length > 1 ? 's' : ''}, aucun cassé`)
  return { at: now.toISOString(), items, info: { kb, load: load1, pages: urls.length, by: c?.by ?? null, server: (H('server') || '').slice(0, 40) || null } }
}
