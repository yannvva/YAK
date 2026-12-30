import test from 'node:test'
import assert from 'node:assert/strict'
import { agentsOf, SKILLS0 } from '../src/lib/presets.ts'
import { pickSkills } from '../src/lib/context.ts'
import { askedMethod, methodRules } from '../src/lib/ops.ts'
import { checkAmounts, trust } from '../src/lib/verif.ts'
import { COLLS } from '../src/types.ts'
const D: any = Object.fromEntries(COLLS.map(c => [c, []])), yak = agentsOf(D)[0]
/** Demandes écrites comme dans la vraie vie, avec le savoir-faire attendu (vide : aucun) */
const REAL: [string, string][] = [
  ['Le client conteste son paiement', 's-litige'], ['un client veut être remboursé, je réponds quoi ?', 's-reponse|s-litige'], ['fais moi un devis pour refaire une salle de bain', 's-devis'],
  ['combien je dois vendre ce kit pour gagner 40 % ?', 's-prix'], ['le bouton payer ne fait rien', 's-bug'], ['mon site est lent', 's-bug'],
  ['écris un post pour insta', 's-social'], ['trouve moi des clients pour DCR', 's-prospect'], ['la mairie n’a pas payé la situation 3', 's-relance'],
  ['relance le client pour la facture', 's-relance'], ['est ce que je dois arrêter VanderK ?', 's-decision'], ['lis ce contrat et dis moi les pièges', 's-contrat'],
  ['on répond à cet appel d’offres ?', 's-dce'], ['rédige le mémoire technique lot charpente', 's-memoire'], ['compte rendu de la réunion de chantier d’hier', 's-chantier'],
  ['résume mon appel avec le fournisseur', 's-reunion'], ['mes conditions générales de vente sont bonnes ?', 's-legal|s-contrat'], ['il manque quoi dans mes mentions légales', 's-legal'],
  ['je me suis fait pirater', 's-securite'], ['ma clé api a fuité', 's-securite'], ['rends ce texte moins robot', 's-humain'],
  ['ce texte fait trop chatgpt', 's-humain'], ['regarde les prix des concurrents de BearPop', 's-veille'], ['récupère tous les produits de ce site', 's-collecte'],
  ['fais un tableau excel de mes dépenses', 's-excel'], ['fais moi un courrier word pour la banque', 's-word'], ['améliore la description du kit ours brun', 's-produit'],
  ['je veux être premier sur google', 's-seo'], ['écris un article de blog sur les ours en peluche', 's-seo'], ['demande une remise au fournisseur chinois', 's-nego'],
  ['il me reste combien sur le compte à la fin du mois ?', 's-treso'], ['qu’est ce que je paie en premier', 's-treso'], ['organise ma semaine', 's-semaine'],
  ['fais le bilan du mois', 's-bilan'], ['comment s’est passé novembre par rapport à octobre', 's-bilan'], ['vérifie ce devis avant que je l’envoie', 's-verif'],
  ['prépare un mail à ma cliente', 's-mail'], ['réponds à ce mail', 's-mail'], ['ma page d’accueil ne vend pas', 's-conversion'],
  ['les gens abandonnent leur panier', 's-conversion|s-newsletter'], ['prépare une newsletter de noel', 's-newsletter'], ['mets en ligne la nouvelle version', 's-livraison'],
  ['checklist avant la mise en ligne de RYTU', 's-livraison'], ['fiche app store de RYTU', 's-store'], ['mon appli a été refusée par apple', 's-store'],
  ['fais une facture pour la commune', 's-facture'], ['c’est quoi factur-x et est ce que je suis obligé', 's-facture'], ['réassort des spatules, j’en commande combien ?', 's-amazon'],
  ['ce produit amazon est rentable ?', 's-amazon'], ['augmente mes tarifs, comment faire', 's-prix'], ['calcule ma marge sur le coussin', 's-prix'],
  ['avis google négatif, je réponds quoi', 's-litige|s-reponse'], ['un colis est perdu', 's-reponse|s-litige'], ['fais une procédure pour les retours', 's-procedure'],
  ['où en est le projet RYTU, fais un point complet pour mon associé', 's-point'], ['traduis cette fiche en italien', 's-traduction'], ['écris en anglais au fournisseur', 's-traduction|s-nego|s-mail'],
  ['rapport d’avancement de DCR', 's-point'], ['checklist d’arrivée d’un nouveau salarié', 's-procedure'], ['relance le devis sans réponse de la mairie', 's-prospect|s-relance'],
  ['est ce que ce serait mieux de prendre un salarié ou un sous traitant', 's-decision'], ['texte pour tiktok sur le nouvel ours', 's-social'], ['bonjour', ''],
  ['merci', ''], ['quel temps fait il', ''], ['mets un rdv demain à 15h', ''],
  ['combien j’ai gagné ce mois ci', '|s-bilan|s-treso'], ['le client n’a toujours pas réglé, on fait quoi', 's-relance'], ['prépare une offre de prix pour 120 m² de carrelage', 's-devis'],
  ['je sais pas si je garde bearpop ou pas', 's-decision'], ['corrige les fautes et rends ça plus fluide', 's-humain'], ['trouve des idées de contenu pour les réseaux de Plele', 's-social'],
  ['analyse le rc et le cctp', 's-dce'], ['mon site s’affiche mal sur iphone', 's-bug'], ['combien me coûte vraiment ce produit', 's-prix'],
  ['est ce que ma politique de cookies est conforme', 's-legal'], ['écris une lettre de résiliation pour mon assurance', 's-word|s-contrat'], ['compare ces deux fournisseurs', 's-nego|s-decision'],
  ['fais un tableau de mes chantiers', 's-excel'], ['réponds poliment non à ce partenariat', 's-mail'], ['le fournisseur propose 3 % de remise je dis quoi', 's-nego'],
  ['un client râle parce que son ours est arrivé cassé', 's-reponse|s-litige'], ['prépare ma réunion de lundi', 's-reunion'], ['est ce que mon mot de passe est sûr', 's-securite'],
  ['relis moi ça avant envoi', 's-verif'], ['pourquoi personne n’achète sur ma boutique', 's-conversion'], ['liste moi les expos à Lille ce mois ci', 's-collecte'],
  ['faut il recruter', 's-decision'], ['prépare les chiffres pour le comptable', 's-bilan|s-excel'], ['deploie la version 2 de rytu', 's-livraison'],
  ['mon kbis', ''], ['ouvre les devis', 's-devis|'], ['texte de présentation de DCR pour une plaquette', 's-word|s-humain'],
  ['comment on fait un avoir', 's-facture'], ['écris la fiche du kit mini ours', 's-produit'], ['cherche des mairies à contacter', 's-prospect'],
  ['mets ça en anglais', 's-traduction'], ['un prospect hésite, comment le convaincre', 's-prospect|s-nego|s-decision'], ['ma facture 12 est fausse, je fais quoi', 's-facture'],
  ['écris la légende de ma vidéo', 's-social'], ['quels lots je peux prendre dans ce marché public', 's-dce'], ['le site met 8 secondes à charger', 's-bug'],
  ['réécris ma page de présentation', 's-humain|s-conversion'], ['je dois payer urssaf et fournisseur, lequel d’abord', 's-treso'], ['note de version pour rytu 1.3', 's-livraison'],
  ['un client demande où est son colis', 's-reponse'], ['clause de non concurrence, c’est normal ?', 's-contrat'], ['prix de revient d’un coussin', 's-prix'],
  ['planning de la semaine prochaine', 's-semaine'], ['idée d’article pour attirer du monde', 's-seo'], ['courrier à la mairie pour un retard de travaux', 's-word'],
  ['le concurrent a baissé ses prix', 's-veille|s-prix'], ['prends des notes de l’entretien', 's-reunion'], ['guide pour préparer une commande', 's-procedure'],
  ['traduction allemande de la fiche', 's-traduction'], ['vérifie mon mémoire', 's-verif|s-memoire'], ['sauvegarde de la base, on est protégés ?', 's-securite']
]
test('117 demandes réelles : le bon savoir-faire est joint', () => {
  const miss = REAL.filter(([q, w]) => { const l = pickSkills(yak, SKILLS0, q).map(s => s.id), W = w.split('|'); return !(l.length ? W.some(x => l.includes(x)) : W.includes('')) }); assert.ok(miss.length <= 3, `${miss.length} ratées : ${miss.map(x => x[0]).join(' / ')}`)
})
test('l’IA ouvre elle-même une méthode qui manque', () => {
  const s = SKILLS0.find(x => x.id === 's-prix')!; assert.equal(askedMethod('méthode : Prix et marge', SKILLS0), s); assert.equal(askedMethod('méthode : inconnue', SKILLS0), null); assert.equal(askedMethod('factures en retard', SKILLS0), undefined); const t = methodRules([s.name, 'Devis et chiffrage'], '<savoir_faire nom="Prix et marge">'); assert.ok(t.includes('Devis et chiffrage') && !t.includes('Prix et marge'))
})
test('montants : un chiffre sans origine est repéré, un calcul juste ne l’est pas', () => {
  const src = 'Facture mairie 18 400,00 €, acompte 2 000 €. Kit 29,90 €, coût 11,50 €. 27 paiements'
  assert.deepEqual(checkAmounts('La mairie te doit **18 400 €**.', src), { ok: 1, odd: [] }); assert.deepEqual(checkAmounts('La mairie te doit 19 750 €.', src).odd, ['19 750 €']); assert.equal(checkAmounts('Reste 16 400 € après l’acompte.', src).odd.length, 0); assert.equal(checkAmounts('Marge : 18,40 € par kit.', src).odd.length, 0); assert.equal(checkAmounts('Soit 22 080 € TTC.', src).odd.length, 0)
  assert.equal(checkAmounts('Compte environ 500 € de publicité.', src).odd.length, 0); assert.equal(checkAmounts('| A | 18 400 € |\n| B | 2 000 € |\n| Total | 20 400 € |', src).odd.length, 0); assert.deepEqual(checkAmounts('Tout va bien.', src), { ok: 0, odd: [] })
})
test('fiabilité : doublons, numéros manquants, dates et justificatifs', () => {
  const now = '2026-12-30', M = (id: string, x: object) => ({ id, label: 'Hébergement', kind: 'expense', amount: 2900, date: '2026-12-20', repeat: 'none', createdAt: now, ...x }), d: any = { ...D, projects: [{ id: 'p', name: 'P', status: 'actif', url: 'https://p.fr' }], checks: [{ id: 'p', checkedAt: '2026-12-20T00:00:00Z', ok: true, url: 'https://p.fr' }], money: [M('a', { projectId: 'p' }), M('b', { projectId: 'p' }), M('v1', { kind: 'income', projectId: 'p' }), M('v2', { kind: 'income', projectId: 'p' }), M('f1', { kind: 'income', ref: 'F-2026-001', projectId: 'p', label: 'x' }), M('f3', { kind: 'income', ref: 'F-2026-003', projectId: 'p', label: 'y' }), M('o', { kind: 'income', open: true, label: 'Mairie', projectId: 'p' })], tasks: [{ id: 't', title: 'Vieille', due: '2026-10-01', done: false, createdAt: now }] }
  const k = trust(d, now).map(f => f.key); assert.ok(k.includes('q2a')); assert.ok(!k.some(x => x === 'q2v1'), 'deux ventes égales sont normales'); assert.ok(k.some(x => x.startsWith('qn')) && k.includes('qd') && k.includes('qj') && k.includes('qo') && k.includes('qsp')); assert.deepEqual(trust(D, now), [])
})
