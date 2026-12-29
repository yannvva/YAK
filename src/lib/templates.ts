import type { Flow, VideoTpl } from '../types.ts'
import { BASE } from './video.ts'

/** Modèles prêts : « Lancer » suffit, « Personnaliser » en fait ta version */
export type Template = { id: string; name: string; does: string; flow: Omit<Flow, 'urls'> }
const V = (x: Partial<VideoTpl>): VideoTpl => ({ ...BASE, ...x, show: { ...BASE.show, ...x.show } }), F = (tpl: VideoTpl, x: Partial<Flow> = {}): Template['flow'] => ({ kind: 'video', each: 'main', deep: true, max: 15, from: 'web', tpl, ...x })
export const TEMPLATES: Template[] = [
  { id: 'v-weekend', name: 'Que faire ce week-end', does: 'Six événements, une affiche chacun, du vendredi au dimanche', flow: F(V({})) },
  { id: 'v-semaine', name: 'L’agenda de la semaine', does: 'Une liste claire, facile à enregistrer et à partager', flow: F(V({ look: 'liste', title: 'L’agenda de la semaine', span: '7', count: 10, bg: '#0B1F3A', accent: '#FFC83D', end: 'Enregistre pour ne rien oublier' })) },
  { id: 'v-top', name: 'Top 5 du mois', does: 'Cinq cartes illustrées avec date, lieu et prix', flow: F(V({ look: 'carte', title: 'Le top {nombre} de {mois}', sub: 'Nos idées de sorties', span: '30', count: 5, sec: 3.4, bg: '#4B1D6B', accent: '#FF6F91', end: 'Lequel tu choisis ?' })) },
  { id: 'v-gratuit', name: 'Sorties gratuites', does: 'Seulement ce qui ne coûte rien, sur 30 jours', flow: F(V({ look: 'carte', title: '{nombre} sorties gratuites', span: '30', free: true, count: 6, bg: '#0C4A3E', accent: '#B8F34A', end: 'À partager à tes amis', show: { ...BASE.show, price: false } })) },
  { id: 'v-teaser', name: 'Un seul événement', does: 'Une annonce courte pour le prochain événement', flow: F(V({ title: 'À ne pas manquer', count: 1, sec: 5, span: 'tout', bg: '#101014', accent: '#E3263C', end: 'Réserve ta place' })) },
  { id: 'v-carre', name: 'Format carré', does: 'Pour le fil Facebook ou LinkedIn, dans un ton posé', flow: F(V({ look: 'carte', size: '1:1', title: 'Nos prochains rendez-vous', span: '30', count: 4, bg: '#F3EFE8', ink: '#1B1B1F', accent: '#1F5EFF', font: 'elegante', end: 'Au plaisir de vous y voir' })) },
  { id: 'r-agenda', name: 'Récolter un agenda', does: 'Suit une page d’agenda chaque jour et garde les nouveautés', flow: { kind: 'evenements', each: 'jour', deep: true, max: 15, task: true } },
  { id: 'r-prix', name: 'Veille de prix', does: 'Relève des prix chaque jour et signale ce qui bouge', flow: { kind: 'prix', each: 'jour', task: true } },
  { id: 'r-page', name: 'Page à surveiller', does: 'Appel d’offres, règlement, concurrent : prévient si le texte change', flow: { kind: 'page', each: 'jour', task: true } },
  { id: 'r-idees', name: 'Idées de publications', does: 'Chaque semaine, trois sujets trouvés sur Internet pour tes réseaux, avec leurs sources', flow: { kind: 'agent', each: 'semaine', agentId: 'a-web', ask: 'Cherche sur Internet trois sujets d’actualité ou événements à venir qui intéressent les clients de ce projet. Pour chacun : pourquoi maintenant, trois faits précis avec leur source, et une première ligne de publication. N’invente aucun lien entre la marque et le sujet.' } },
  { id: 'r-relances', name: 'Relances de la semaine', does: 'Factures en retard et devis sans réponse, avec les mails prêts à relire', flow: { kind: 'agent', each: 'semaine', agentId: 'a-client', ask: 'Quelles factures sont en retard et quels devis attendent une réponse ? Classe-les par montant et prépare un mail de relance pour les trois plus importants.' } },
  { id: 'r-sites', name: 'Contrôle de mes sites', does: 'Pannes, lenteurs, certificats et bugs à corriger en premier', flow: { kind: 'agent', each: 'semaine', agentId: 'a-dev', ask: 'Fais le contrôle de mes sites : pannes, lenteurs, certificats et domaines à renouveler, bugs ouverts. Donne les trois corrections à faire en premier.' } },
  { id: 'r-lundi', name: 'Le point de la semaine', does: 'Ton chef de projet prépare les priorités et les relances', flow: { kind: 'agent', each: 'semaine', agentId: 'a-pilote', ask: 'Prépare ma semaine : au plus cinq priorités avec la première action de chacune, qui relancer, et ce qui bloque.' } },
]
