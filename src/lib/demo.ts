import { type Incident, type Check, COLLS, COLORS, type Coll, type Data, type Item, type Project, type Sync, type Repeat, type Store } from '../types.ts'
import { demoTeam } from './team.ts'
import { FACTS, KNOWN_COMPANY, READ_AT } from './known.ts'
import { addDays, addMonths, today } from './logic.ts'

const KEY = 'yvpro-demo-v6'

const EXTRA: Record<string, Partial<Project>> = {
  bearpop: { local: 'C:\\Sites\\bearpop', repo: 'exemple/bearpop', admin: 'https://bearpop.fr', drive: 'https://drive.google.com/drive/folders/exempleexempleexempleexemple', supabase: 'https://exempleexempleexempl.supabase.co', supabaseKey: 'sb_publishable_exemple', kind: 'boutique', goal: 120000, audit: ['mentions', 'https', 'mobile', 'cgv', 'paiement'] }, rytu: { repo: 'exemple/rytu', kind: 'app', audit: ['https'] }, dcr: { companyId: 'co2', kind: 'btp', company: 'DCR Design Construction et Rénovation' },
}

const NEW = ['env', 'base', 'service', 'commande']
const TECH = (at: string): Item[] => { const t = today(), I = (id: string, projectId: string, type: Item['type'], title: string, x: Partial<Item>): Item => ({ id, projectId, type, title, state: 'ligne', ...x, createdAt: at }); return [
  I('e1', 'bearpop', 'env', 'Site public', { env: 'prod', url: 'https://bearpop.fr', category: 'Hébergeur exemple', branch: 'main', version: '1.4.0' }), I('e2', 'bearpop', 'env', 'Site de test', { env: 'preprod', category: 'Hébergeur exemple', branch: 'develop', state: 'travaux' }),
  I('e3', 'bearpop', 'base', 'Boutique', { env: 'prod', engine: 'PostgreSQL', place: 'Europe', backup: addDays(t, -9), every: 7 }), I('e4', 'bearpop', 'service', 'Paiement', { category: 'Paiement' }), I('e5', 'bearpop', 'service', 'Envoi d’e-mails', { category: 'E-mails', state: 'essai' }),
  I('e6', 'bearpop', 'commande', 'Mettre en ligne', { body: 'npm run build && npm run deploy', state: 'ok' }), I('e7', 'rytu', 'env', 'Application', { env: 'prod', url: 'https://rytu.fr', branch: 'main' }), I('e8', 'rytu', 'base', 'Comptes', { env: 'prod', engine: 'Firestore', place: 'Europe' }),
] }
/** Dépôts inventés : ces commits n'existent pas */
const SYNC = (at: string): Sync[] => {
  const h = (n: number) => new Date(Date.now() - n * 36e5).toISOString(), U = 'https://github.com'
  const R = (id: string, hours: number, ok: boolean, msgs: string[], weeks: number[], language: string): Sync => ({ id: 'gh-' + id, projectId: id, at, github: {
    repo: 'exemple/' + id, url: U, private: true, branch: 'main', language, pushedAt: h(hours), commits: msgs.map((m, i) => ({ sha: ['a41f09c', '7be2d10', 'c93e5aa', '18d7f42', 'f06b3e1'][i], msg: m[0].toUpperCase() + m.slice(1), by: 'yv', at: h(hours + i * 19), url: U })), weeks, more: false,
    pulls: ok ? [{ n: 24, title: 'Nouvelle page produit', by: 'yv', at: h(30), url: U }] : [], issues: [{ n: 21, title: 'Le bouton déborde sur mobile', by: 'client', at: h(70), url: U + '/exemple' }], branches: ['main', 'develop'],
    run: { name: 'Tests', status: 'completed', result: ok ? 'success' : 'failure', at: h(hours), url: U, branch: 'main' }, release: ok ? { tag: 'v1.4.0', at: h(200), url: U } : null, deploy: ok ? { env: 'production', state: 'success', at: h(hours) } : null } })
  return [R('bearpop', 2, true, ['corrige le panier sur mobile', 'ajoute le kit polaire', 'accélère les images', 'met à jour les textes', 'prépare la livraison'], [3, 6, 2, 8, 5, 9, 4, 7, 11, 6, 9, 12], 'TypeScript'), R('rytu', 27, false, ['nouvel éditeur de rythmes', 'corrige le son au démarrage', 'range les composants'], [0, 2, 5, 1, 0, 4, 6, 3, 2, 7, 5, 4], 'JavaScript'),
    { id: 'st-bearpop', projectId: 'bearpop', at, sales: { currency: 'eur', live: true, partial: false, others: false, today: 5980, d30: 84000, n30: 27, basket: 3231, prev30: 61000, days: [0, 2990, 5980, 0, 2990, 3290, 0, 2990, 2990, 5980, 0, 0, 3290, 2990, 5980, 2990, 0, 2990, 6280, 2990, 0, 2990, 3290, 2990, 2990, 0, 5980, 2990, 2060, 5980], from: addDays(today(), -29), months: {}, refunds30: 2990, failed30: 1, available: 31240, pending: 8970, subs: null, moreSubs: false,
      recent: [['Commande 1042', 3, 2990, 0, 'succeeded'], ['Commande 1041', 6, 2990, 0, 'succeeded'], ['Commande 1040', 28, 3290, 0, 'failed'], ['Commande 1039', 30, 2990, 2990, 'succeeded']].map(([what, hr, amount, refunded, status], i) => ({ id: 'ch_exemple' + i, what: String(what), at: h(Number(hr)), amount: Number(amount), refunded: Number(refunded), status: String(status), currency: 'eur' })), disputes: [{ id: 'dp_exemple', amount: 2990, currency: 'eur', reason: 'product_not_received', due: h(-24 * 6) }] } },
    { id: 'sb-bearpop', projectId: 'bearpop', at, supabase: { ref: 'exempleexempleexempl', ok: true, ms: 84, version: 'exemple' } },
    { id: 'ps-bearpop', projectId: 'bearpop', at, scores: { url: 'https://bearpop.fr/', performance: 68, accessibility: 92, practices: 96, seo: 100 } }]
}

/** Exemples fictifs : tâches, montants et dates sont inventés pour montrer l'outil. */
function seed(): Data {
  const t = today(), at = new Date().toISOString()
  const P = (id: string, name: string, url: string, status: 'actif' | 'encours', i: number, description = '') =>
    ({ id, name, url, status, description, color: COLORS[i], createdAt: at, links: [] })
  const D = (id: string, projectId: string, title: string, n: number, category: string, repeat: Repeat) => ({ id, projectId, title, date: addDays(t, n), category, repeat, done: false, createdAt: at })
  const M = (id: string, projectId: string | undefined, label: string, kind: 'income' | 'expense', eur: number, n: number, repeat: Repeat) => ({ id, projectId, label, kind, amount: eur * 100, date: addDays(t, n), repeat, createdAt: at })
  const T = (id: string, projectId: string, title: string, due?: number) => ({ id, projectId, title, due: due === undefined ? undefined : addDays(t, due), done: false, createdAt: at })
  const I = (id: string, projectId: string, type: Item['type'], title: string, state: string, x: Partial<Item>): Item => ({ id, projectId, type, title, state, ...x, createdAt: at })
  return {
    projects: ([
      P('dcr', 'DCR', '', 'actif', 3, 'Entreprise de bâtiment'), P('bearpop', 'BearPop', 'https://bearpop.fr', 'actif', 2), P('rytu', 'RYTU', 'https://rytu.fr', 'actif', 0), P('plele', 'Plele', 'https://plele.fr', 'actif', 1), P('vanderk', 'VanderK', 'https://vanderksas.fr', 'actif', 4),
    ] as Project[]).map(p => { const f = FACTS.find(x => x.name === p.name); return { ...p, ...EXTRA[p.id], ...f?.project, ...(f?.own && { companyId: KNOWN_COMPANY.id }), ...(f?.project.audit && { audit: f.project.audit }) } }),
    tasks: [...FACTS.flatMap(f => (f.tasks ?? []).map(([title, note, high], i) => ({ id: `r-${f.name}-${i}`, title, note, high, projectId: f.name.toLowerCase(), done: false, createdAt: READ_AT }))), T('t1', 'bearpop', 'Répondre aux clients en attente', 0), T('t2', 'rytu', 'Publier un article de blog', 9), T('t3', 'vanderk', 'Répondre au devis de l’usine', -1), T('t4', 'plele', 'Préparer les expositions de février', 23), { ...T('t6', 'dcr', 'Relancer un devis', 4), wait: 'la réponse du client', note: 'Appeler si rien reçu avant la date.' }, { ...T('t5', 'rytu', 'Lister les idées de cours'), doing: true, steps: [{ t: 'Rythmes de base', ok: true }, { t: 'Gammes', ok: true }, { t: 'Accords', ok: false }] }, { ...T('t7', 'dcr', 'Préparer le dossier de l’appel d’offres', 7), who: 'Karim Exemple', whoId: 'u3', doing: true, high: true, steps: [{ t: 'Attestations', ok: true }, { t: 'Mémoire technique', ok: false }, { t: 'Chiffrage', ok: false }] }, { ...T('t8', 'bearpop', 'Vérifier les stocks', 3), repeat: 'weekly' as const }, { ...T('t9', 'plele', 'Choisir les couleurs du site'), done: true, doneAt: at }, { ...T('t10', 'dcr', 'Envoyer le compte rendu de chantier'), done: true, doneAt: at }],
    deadlines: [D('d1', 'bearpop', 'Déclaration de TVA', 18, 'Administratif', 'monthly'), D('d5', 'dcr', 'Attestation à renouveler', 12, 'Administratif', 'none'), D('d2', 'vanderk', 'Renouveler le domaine', 34, 'Domaine', 'yearly'), D('d3', 'plele', 'Mise en ligne', 51, 'Lancement', 'none'), D('d4', 'rytu', 'Renouveler l’assurance', 66, 'Assurance', 'yearly')],
    money: [M('m1', 'bearpop', 'Ventes', 'income', 840, 0, 'none'), M('m2', 'bearpop', 'Hébergement', 'expense', 29, -40, 'monthly'), M('m3', 'rytu', 'Abonnements', 'income', 120, 0, 'none'), M('m4', undefined, 'Boîte mail pro', 'expense', 12, -20, 'monthly'), M('m5', 'rytu', 'Outil de design', 'expense', 110, 42, 'yearly'),
      ...[610, 720, 390, 540, 480].map((v, i) => ({ ...M('m6' + i, 'bearpop', 'Ventes', 'income', v, 0, 'none'), date: addMonths(t, -1 - i) })), M('m7', 'bearpop', 'Achat de tissu', 'expense', 260, -33, 'none'),
      { ...M('f1', 'dcr', 'Situation n° 3, école', 'income', 18400, -48, 'none'), open: true, due: addDays(t, -18), who: 'Commune exemple', ref: 'F-2026-031', vat: 20, site: 'i8' }, { ...M('f2', 'dcr', 'Acompte gymnase', 'income', 9600, -12, 'none'), open: true, due: addDays(t, 18), who: 'Collectivité exemple', ref: 'F-2026-034', vat: 20, site: 'i9' }, { ...M('f3', 'dcr', 'Location d’échafaudage', 'expense', 1250, -20, 'none'), open: true, due: addDays(t, 5), who: 'Fournisseur exemple' }, { ...M('m8', 'dcr', 'Situation n° 2, école', 'income', 1450, -25, 'none'), vat: 20, site: 'i8', issued: addDays(t, -50) }],
    docs: [{ id: 'o1', projectId: 'bearpop', title: 'Conditions générales de vente', category: 'Juridique', url: 'https://bearpop.fr', createdAt: at }, { id: 'o2', projectId: 'dcr', title: 'Attestation d’assurance', category: 'Assurance', expires: addDays(t, 40), url: 'https://example.com', createdAt: at }, { id: 'o3', projectId: 'dcr', title: 'Marché signé, école', category: 'Contrat', url: 'https://example.com', createdAt: at }, { id: 'o4', projectId: 'rytu', title: 'Logo', category: 'Logo et images', url: 'https://example.com', createdAt: at }],
    contacts: [{ id: 'c1', projectId: 'bearpop', name: 'Fournisseur tissu', role: 'Fournisseur', email: 'contact@example.com', createdAt: at }, { id: 'c2', projectId: 'dcr', name: 'Commune exemple', role: 'Client', email: 'mairie@example.com', createdAt: at }, { id: 'c4', projectId: 'vanderk', name: 'Usine exemple', role: 'Fournisseur', email: 'usine@example.com', phone: '01 00 00 00 00', createdAt: at }, { id: 'c5', projectId: 'plele', name: 'Galerie exemple', role: 'Partenaire', email: 'galerie@example.com', createdAt: at }, { id: 'c3', name: 'Cabinet comptable exemple', role: 'Comptable', email: 'compta@example.com', createdAt: at }],
    companies: [{ ...KNOWN_COMPANY, kbisDate: addDays(addMonths(t, -3), 6), createdAt: at }, { id: 'co2', name: 'DCR Design Construction et Rénovation', legal: 'SAS', note: 'Complète cette fiche avec la recherche automatique.', createdAt: at }],
    mailboxes: [{ id: 'b2', projectId: 'rytu', address: 'contact@rytu.fr', usage: 'Contact du site', createdAt: at }, { id: 'b3', projectId: 'vanderk', address: 'contact@vanderksas.fr', usage: 'Contact du site', createdAt: at }, { id: 'b1', projectId: 'bearpop', address: 'contact@bearpop.fr', usage: 'Service client', createdAt: at }],
    follows: [{ id: 'w1', kind: 'suivi', state: 'attente', from: 'Usine exemple', mail: 'usine@example.com', subject: 'Délai pour les lacets', projectId: 'vanderk', box: 'd3', due: t, createdAt: at }, { id: 'w2', kind: 'suivi', state: 'attente', from: 'Galerie exemple', mail: 'galerie@example.com', subject: 'Proposition de partenariat', projectId: 'plele', due: addDays(t, 3), createdAt: at }],
    items: [
      I('n1', 'bearpop', 'reseau', 'Instagram', 'actif', { net: 'instagram', handle: '@compte.exemple', fans: 2480, fansWas: 2391, every: 3, last: addDays(t, -2), core: true, two: true }), I('n2', 'bearpop', 'reseau', 'TikTok', 'actif', { net: 'tiktok', handle: '@compte.exemple', fans: 910, fansWas: 915, every: 7, last: addDays(t, -16), core: true }), I('n3', 'bearpop', 'reseau', 'Facebook', 'creer', { net: 'facebook', core: true, every: 7 }),
      I('n4', 'bearpop', 'reseau', 'Pinterest', 'actif', { net: 'pinterest', handle: '@compte.exemple', fans: 134, every: 14, last: addDays(t, -6) }), I('n5', 'rytu', 'reseau', 'YouTube', 'actif', { net: 'youtube', handle: '@compte.exemple', fans: 320, every: 14, last: addDays(t, -9), core: true, two: true }),
      I('rv1', 'dcr', 'rdv', 'Réunion de chantier, école', 'prevu', { start: addDays(t, 2), at: '10:30', dur: 90, client: 'Commune exemple', place: 'École, salle 2' }), I('mt1', 'dcr', 'materiel', 'Camionnette exemple', 'service', { category: 'Véhicule', sku: 'AA-000-AA', client: 'Équipe 1', amount: 1850000, start: addDays(t, -400), backup: addDays(t, -350), every: 365 }), I('mt2', 'dcr', 'materiel', 'Perforateur exemple', 'sorti', { category: 'Outillage', place: 'École', amount: 42000, end: addDays(t, 200) }),
      I('dv1', 'dcr', 'piece', 'Rénovation de la cantine', 'accepte', { pk: 'devis', ref: `D-${t.slice(0, 4)}-001`, client: 'Commune exemple', address: '1 place de la Mairie, 75000 Paris', start: addDays(t, -20), end: addDays(t, 10), op: 'services', amount: 1840000, lines: [{ t: 'Dépose des anciens revêtements', q: 120, u: 'm²', p: 1500, v: 20 }, { t: 'Peinture, deux couches', q: 320, u: 'm²', p: 2200, v: 20 }, { t: 'Sol souple, fourniture et pose', q: 120, u: 'm²', p: 7967, v: 10 }] }), I('dv2', 'dcr', 'piece', 'Reprise de façade', 'envoye', { pk: 'devis', ref: `D-${t.slice(0, 4)}-002`, client: 'Syndic exemple', address: '2 rue Exemple, 75000 Paris', start: addDays(t, -4), end: addDays(t, 26), op: 'services', amount: 960000, lines: [{ t: 'Nettoyage et reprise des fissures', q: 1, u: 'forfait', p: 960000, v: 10 }] }),
      I('po1', 'bearpop', 'post', 'Coulisses de l’atelier', 'pret', { start: addDays(t, 2), nets: ['instagram', 'tiktok'] }), I('po2', 'bearpop', 'post', 'Avant et après : ours personnalisé', 'prepa', { start: addDays(t, 6), nets: ['instagram'] }), I('po3', 'bearpop', 'post', 'Idées cadeaux de la Saint-Valentin', 'idee', { nets: ['pinterest', 'instagram'] }), I('po4', 'bearpop', 'post', 'Merci pour cette année', 'publie', { start: addDays(t, -2), nets: ['instagram'] }),
      I('i1', 'bearpop', 'produit', 'Kit ours brun', 'vente', { price: 2990, cost: 1150, stock: 42, low: 10 }), I('i2', 'bearpop', 'produit', 'Kit ours polaire', 'vente', { price: 3290, cost: 1300, stock: 6, low: 10 }), I('i3', 'bearpop', 'produit', 'Kit mini ours', 'prepa', { price: 1890, cost: 800, stock: 0, low: 10 }),
      I('i4', 'rytu', 'fonction', 'Partage des morceaux', 'encours', { version: '1.2' }), I('i5', 'rytu', 'fonction', 'Cours pour débutants', 'prevu', {}), I('i6', 'rytu', 'fonction', 'Export audio', 'idee', {}), I('i7', 'rytu', 'fonction', 'Éditeur en ligne', 'livre', { version: '1.0' }),
      I('i8', 'dcr', 'chantier', 'Rénovation d’une école', 'encours', { client: 'Commune exemple', place: 'Essonne', amount: 18500000, progress: 45, start: addDays(t, -90), end: addDays(t, 60) }), I('i9', 'dcr', 'chantier', 'Extension de gymnase', 'etude', { client: 'Collectivité exemple', place: 'Yvelines', amount: 32000000, progress: 0 }),
      ...([['Spatules bois, lot de 6', 'Nordic Kitchen', 'Amazon.fr', 2490, 520, 90, 480, 118, 62, 0, 96], ['Rouleau à pâtisserie', 'Nordic Kitchen', 'Amazon.de', 1990, 610, 80, 460, 44, 210, 0, 91], ['Coussin de grossesse en C', 'Olymea', 'Amazon.fr', 4990, 1650, 210, 890, 71, 38, 300, 88], ['Housse de coussin', 'Olymea', 'Amazon.it', 1990, 820, 70, 430, 9, 140, 0, 41], ['Lacets plats 120 cm', 'MonLacets', 'Amazon.fr', 690, 90, 20, 285, 164, 980, 0, 100], ['Kit ours à peindre', 'BearPop', 'Amazon.fr', 2990, 980, 130, 560, 26, 0, 0, 72]] as const).map(([title, brand, market, price, cost, ship, fee, sold, stock, way, box], i) => I('z' + i, 'vanderk', 'offre', title, 'vente', { brand, market, price, cost, ship, fee, sold, stock, way: way || undefined, box, vat: 20, rate: 15, lead: 35, sku: `EX-${100 + i}`, client: 'Usine exemple' })),
      I('h1', 'vanderk', 'achat', 'Coussin de grossesse en C', 'route', { client: 'Usine exemple', qty: 300, amount: 495000, start: addDays(t, -22), end: addDays(t, 13) }), I('h2', 'vanderk', 'achat', 'Lacets plats, réassort', 'clos', { client: 'Usine exemple', qty: 1000, amount: 90000, start: addDays(t, -70), end: addDays(t, -30) }),
      I('g1', 'bearpop', 'bug', 'La boutique affiche 0 produit', 'ouvert', { level: 'haut', env: 'prod', url: 'https://bearpop.fr/shop', note: 'Ouvrir /shop : « 0 produit trouvé », avec le message « Chargement lent ».' }), I('g2', 'rytu', 'bug', 'Le son démarre en retard sur Safari', 'encours', { level: 'moyen', env: 'prod', note: 'Lancer une boucle dès l’ouverture de la page.' }), I('g3', 'rytu', 'bug', 'Compilation en échec', 'verif', { level: 'moyen', env: 'dev', body: 'src/player.js:42\nTypeError: context is undefined\n    at start (src/player.js:42:11)' }),
      ...FACTS.flatMap(f => (f.items ?? []).map((x, i) => ({ ...x, id: `s-${f.name}-${i}`, projectId: f.name.toLowerCase(), createdAt: READ_AT }) as Item)),
      ...TECH(at),
    ],
    notes: [{ id: 'n1', projectId: 'bearpop', title: 'Idées pour le printemps', body: 'Tester un coffret cadeau.\nDemander un nouveau tissu au fournisseur.', updatedAt: at, createdAt: at }],
    journal: [{ id: 'j1', projectId: 'bearpop', text: 'Projet lié à YAK', at }],
    secrets: [], meta: [], ai: [], agents: [], skills: [], chats: [], usage: [], library: [], trash: [], comments: [{ id: 'm1', projectId: 'dcr', on: 't7', text: 'J’ai les attestations. Il manque celle de l’assurance.', by: 'Karim Exemple', byId: 'u3', createdAt: at }],
    memories: [{ id: 'k1', text: 'Vouvoyer les clients, tutoyer dans les notes internes', kind: 'regle', pin: true, createdAt: at }, { id: 'k2', text: 'Ne jamais promettre une date de livraison sans numéro de suivi', kind: 'regle', projectId: 'bearpop', createdAt: at }, { id: 'k3', text: 'Un mémoire technique par lot', kind: 'decision', projectId: 'dcr', createdAt: at }],
    shared: [{ id: 'q1', key: 'horaires', label: 'Horaires', type: 'texte', value: 'Du lundi au vendredi, 9 h à 18 h', createdAt: at }, { id: 'q2', key: 'bandeau-d-information', label: 'Bandeau d’information', type: 'bandeau', value: 'Fermeture du 24 au 31 décembre', from: addDays(t, -4), to: addDays(t, 3), projects: ['bearpop', 'vanderk'], createdAt: at }],
checks: CHECKS(at, t), sync: SYNC(at),
  }
}

/** Surveillance inventée : 90 jours de relevés et quelques incidents */
const CHECKS = (at: string, t: string): Check[] => ['bearpop', 'rytu', 'plele', 'vanderk'].map((id, i) => {
  const base = [142, 208, 310, 265][i], ago = (min: number) => new Date(Date.parse(at) - min * 6e4).toISOString(), D = 1440, url = id === 'vanderk' ? 'https://vanderksas.fr' : `https://${id}.fr`
  const inc: Incident[] = [[{ id: 'x1', kind: 'panne', at: ago(41 * D), end: ago(41 * D - 60), why: 'Erreur 502', n: 2 }, { id: 'x2', kind: 'page', url: url + '/shop', at: ago(2 * D + 300), end: null, why: 'aucun produit visible', n: 106 }], [{ id: 'x3', kind: 'lent', at: ago(19 * D), end: ago(19 * D - 90), why: 'Réponse en 3,4 s', n: 3 }, { id: 'x4', kind: 'panne', at: ago(28 * 30), end: ago(27 * 30), why: 'Pas de réponse à temps', n: 1 }], [{ id: 'x5', kind: 'lent', at: ago(12 * D), end: ago(12 * D - 120), why: 'Réponse en 2,8 s', n: 4 }], [{ id: 'x6', kind: 'panne', at: ago(66 * D), end: ago(66 * D - 210), why: 'Certificat expiré', n: 7 }]][i] as Incident[]
  const days = Array.from({ length: 90 }, (_, k) => { const d = addDays(t, k - 89), lost = inc.filter(x => x.kind === 'panne' && x.at.slice(0, 10) === d).reduce((n, x) => n + x.n, 0); return { d, n: 48, ok: 48 - lost, ms: base + (k * 23 + i * 7) % 60 } })
  return { id, ok: true, url, ms: base, checkedAt: at, inc, days, hist: Array.from({ length: 48 }, (_, k) => { const ok = !(i === 1 && k === 19); return { at: ago((47 - k) * 30), ok, ms: ok ? base + (k * 37 + i * 13) % 90 : null } }), pages: (FACTS.find(f => f.name.toLowerCase() === id)?.project.watch ?? []).map(w => w.url.endsWith('/shop') ? { url: w.url, ok: false, why: 'aucun produit visible' } : { url: w.url, ok: true }), sslExpires: addDays(t, 61 + i * 9), domainExpires: addDays(t, 120 + i * 40) }
})

const nested = (v: unknown): boolean => Array.isArray(v) ? v.some(x => Array.isArray(x) || nested(x)) : !!v && typeof v === 'object' && Object.values(v).some(nested)
/** Le partage d'exemple repart en attente à chaque ouverture */
const without = (d: Partial<Data>) => Object.fromEntries(Object.entries(d).map(([c, l]) => [c, (l as { projectId?: string; by?: string }[]).filter(x => x.projectId !== 'atelier-exemple')])) as Partial<Data>
export function demoStore(): Store & { reset(): void } {
  let data: Data
  data = seed()
  try {
    const old = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<Data> | null
    // Une démo enregistrée avant la V2 garde ses fiches et reçoit les nouvelles pages
    if (old) data = { ...data, ...without(old), projects: (old.projects ?? []).filter(p => !p.by).map(p => ({ ...EXTRA[p.id], ...p })), items: !old.items ? data.items : old.items.some(i => NEW.includes(i.type)) || old.sync ? old.items : [...old.items, ...TECH(new Date().toISOString()).filter(i => old.projects?.some(p => p.id === i.projectId))] }
  } catch { /* stockage illisible : on repart des exemples */ }
  const subs = new Map<Coll, (r: any, sure: boolean) => void>()
  const commit = (c: Coll) => {
    try { localStorage.setItem(KEY, JSON.stringify(data)) } catch { /* stockage indisponible : on reste en mémoire */ }
    subs.get(c)?.([...data[c]], true)
  }
  // Dossier d'exemple reçu d'une autre personne
  const GIVEN = (at: string): [Coll, { id: string }][] => { const t = at.slice(0, 10), pid = 'atelier-exemple'; return [['projects', { id: pid, name: 'Atelier exemple', color: '#0A7C92', kind: 'btp', status: 'actif', description: 'Dossier inventé, partagé par une autre personne', by: 'Claire Exemple', createdAt: at } as Project], ['tasks', { id: 'gv1', title: 'Relire le plan de l’atelier', projectId: pid, done: false, due: addDays(t, 2), high: true, createdAt: at } as never], ['tasks', { id: 'gv2', title: 'Choisir le carrelage', projectId: pid, done: false, createdAt: at } as never], ['notes', { id: 'gv3', title: 'Compte rendu', body: 'Visite faite. Il manque les cotes du mur nord.', projectId: pid, updatedAt: at, createdAt: at } as never], ['items', { id: 'gv4', type: 'chantier', title: 'Aménagement de l’atelier', state: 'encours', progress: 30, amount: 2400000, end: addDays(t, 40), projectId: pid, createdAt: at } as never]] }
  const team = demoTeam(new Date().toISOString().slice(0, 10), yes => { const l = GIVEN(new Date().toISOString()); for (const [c, x] of l) (data as any)[c] = (data[c] as { id: string }[]).filter(r => r.id !== x.id && (r as { projectId?: string }).projectId !== 'atelier-exemple'); for (const [c, x] of l) { if (yes) (data[c] as { id: string }[]).push(x) } new Set(l.map(x => x[0])).forEach(commit) })
  return {
    team,
    subscribe(c, next) { subs.set(c, next); next([...data[c]] as any, true); return () => { subs.delete(c) } },
    async save(c, item) {
      if (nested(item)) throw new Error('Tableaux imbriqués refusés, comme dans Firestore')
      const rows = data[c] as { id: string }[], i = rows.findIndex(r => r.id === item.id)
      if (i < 0) rows.push(item); else rows[i] = item
      commit(c)
    },
    async createVault(meta) { if (data.meta.length) throw new Error('Un coffre existe déjà.'); data.meta = [meta]; commit('meta') },
    async rekey(meta, secrets) { data.meta = [meta]; if (secrets.length) data.secrets = secrets; commit('meta'); commit('secrets') },
    async patch(c, id, part) { if (nested(part)) throw new Error('Tableaux imbriqués refusés, comme dans Firestore'); const rows = data[c] as { id: string }[], i = rows.findIndex(r => r.id === id); if (i >= 0) { rows[i] = { ...rows[i], ...part }; commit(c) } },
    async remove(items) {
      for (const [c, id] of items) (data as any)[c] = (data[c] as { id: string }[]).filter(r => r.id !== id)
      new Set(items.map(i => i[0])).forEach(commit)
    },
    reset() { data = seed(); COLLS.forEach(commit) },
  }
}
