import type { Data, Page } from '../types.ts'
import { ago, daysBetween } from './logic.ts'
import { alerts, unique, type Alert, type Level } from './alerts.ts'
import { cash } from './stripe.ts'
import { treso } from './treso.ts'
import { ahead } from './mesure.ts'
import { reviewDue } from './revue.ts'
import { trust } from './verif.ts'

/*
 * Agents sans IA : ils relisent les données déjà présentes et proposent des actions.
 * Ils ne modifient rien. C'est toujours toi qui ajoutes une proposition à tes tâches.
 */
export type AgentId = 'avant' | 'fiable' | 'matin' | 'ventes' | 'clients' | 'code' | 'admin' | 'terrain'
export type Finding = { key: string; level: Level; title: string; why: string; projectId?: string; page: Page | 'modifier'; due?: string; high?: boolean; event?: string; /** page précise, quand celle du projet ne convient pas */ to?: string }
export const AGENTS: Record<AgentId, { name: string; does: string; pages: string[] }> = {
  matin: { name: 'Priorités du matin', does: 'Choisit par quoi commencer, tous projets confondus.', pages: [] },
  ventes: { name: 'Ventes', does: 'Surveille factures en retard, litiges, baisses de ventes et stocks.', pages: ['ventes', 'produits', 'amazon', 'argent'] },
  clients: { name: 'Clients et tâches', does: 'Suit les mails sans réponse, les relances et les tâches qui traînent.', pages: ['contacts', 'taches', 'notes'] },
  code: { name: 'Technique', does: 'Repère tests en échec, demandes oubliées, projets à l’arrêt et sites en panne.', pages: ['code', 'bugs', 'infra', 'site'] },
  terrain: { name: 'Réseaux et chantiers', does: 'Surveille publications, comptes à l’arrêt et fins de chantier.', pages: ['reseaux', 'chantiers', 'feuille', 'fichiers', 'importer'] },
  avant: { name: 'Voir venir', does: 'Prévoit les retards de chantier, les objectifs manqués, les semaines trop chargées et le compte à sec.', pages: [] },
  fiable: { name: 'Fiabilité du suivi', does: 'Contrôle tes données : doublons, factures manquantes, justificatifs, dates dépassées, sources trop vieilles.', pages: [] },
  admin: { name: 'Administratif', does: 'Suit Kbis, échéances, accès à renouveler et dossiers incomplets.', pages: ['societe', 'calendrier', 'acces', 'apercu', 'modifier', 'journal', 'assistant'] },
}
const WHY: Partial<Record<string, string>> = { ventes: 'Sans réponse avant la date limite, l’argent est perdu.', site: 'Un site indisponible fait perdre des visiteurs.', code: 'Une mise en ligne est risquée tant que ce n’est pas réglé.', bugs: 'Un bug connu se corrige plus vite quand son journal est noté.', amazon: 'Une rupture ou une perte coûte vite cher sur Amazon.', produits: 'Risque de vendre un produit indisponible.', base: 'Sans règle d’accès, une table peut être lue par n’importe qui.', infra: 'Tes données ou ton service sont exposés.', societe: 'Un Kbis récent est souvent demandé par les banques et les clients.', acces: 'Un accès expiré peut bloquer un service.', calendrier: 'La date approche.', argent: 'De l’argent est en attente.', taches: 'Tu l’avais prévu.', chantiers: 'La fin de chantier approche.', contacts: 'Des messages attendent.', apercu: 'Un dossier complet évite de chercher.' }
const from = (a: Alert): Finding => ({ key: a.key, level: a.level, title: a.text, why: a.key.startsWith('pg') ? 'Le site répond, mais cette page ne montre pas ce qu’elle devrait.' : a.event && a.key.startsWith('f') && a.text.startsWith('Payer') ? 'Une facture à régler.' : a.event && a.key.startsWith('f') ? 'Ton client ne t’a pas encore payé.' : a.event && a.key.startsWith('w') ? 'L’échange attend une suite.' : WHY[a.page] ?? '', event: a.event, projectId: a.projectId, page: a.page, due: a.date })

function sales(d: Data): Finding[] {
  const out: Finding[] = []
  for (const p of d.projects) {
    const s = d.sync.find(x => x.id === 'st-' + p.id)?.sales
    if (!s || !s.live || p.status === 'pause') continue
    const drop = !s.partial && s.prev30 > 0 ? Math.round((1 - s.d30 / s.prev30) * 100) : 0
    if (drop >= 20) out.push({ key: 'vb' + p.id, level: 'soon', title: `Ventes en baisse de ${drop} %`, why: `${cash(s.d30, s.currency)} en 30 jours, contre ${cash(s.prev30, s.currency)} avant.`, projectId: p.id, page: 'ventes' })
    let quiet = 0
    for (let i = s.days.length - 1; i >= 0 && s.days[i] <= 0; i--) quiet++
    if (s.n30 >= 10 && quiet >= 4) out.push({ key: 'vq' + p.id, level: 'soon', title: `Aucune vente depuis ${quiet} jours`, why: 'C’est inhabituel pour ce projet : fais un achat test.', projectId: p.id, page: 'ventes' })
    if (s.d30 > 0 && s.refunds30 / (s.d30 + s.refunds30) >= .1) out.push({ key: 'vr' + p.id, level: 'soon', title: `${Math.round(s.refunds30 / (s.d30 + s.refunds30) * 100)} % des ventes remboursées`, why: 'Cherche la raison qui revient le plus.', projectId: p.id, page: 'ventes' })
  }
  return out
}
function tech(d: Data, now: string): Finding[] {
  const out: Finding[] = []
  for (const p of d.projects) {
    if (p.status === 'pause') continue
    const s = d.sync.find(x => x.id === 'gh-' + p.id), g = s?.github
    if (!g) continue
    for (const r of g.pulls ?? []) { const n = daysBetween(r.at.slice(0, 10), now); if (n >= 7) out.push({ key: `pr${p.id}-${r.n}`, level: 'soon', title: `Demande #${r.n} ouverte depuis ${n} jours`, why: r.title, projectId: p.id, page: 'code' }) }
    const n = daysBetween(g.pushedAt.slice(0, 10), now)
    if (p.status === 'encours' && n >= 21) out.push({ key: 'pz' + p.id, level: 'info', title: 'Projet en construction à l’arrêt', why: `Dernier push ${ago(g.pushedAt)}. Reprends-le ou mets-le en pause.`, projectId: p.id, page: 'code' })
  }
  return out
}
/** Le compte va passer sous zéro si les clients ne paient pas */
function cash0(d: Data, now: string): Finding[] { const t = treso(d, now); if (!t?.dry || daysBetween(now, t.dry) > 60) return []; const n = daysBetween(now, t.dry); return [{ key: 'tz', level: n <= 14 ? 'urgent' : 'soon', title: n <= 0 ? 'Compte sous zéro' : `Compte sous zéro dans ${n} jour${n > 1 ? 's' : ''} si tes clients ne paient pas`, why: `Point le plus bas prévu : ${cash(t.low.amount, 'eur')}. Relance d’abord les plus grosses factures.`, page: 'argent', due: t.dry }] }
/** Du vendredi au dimanche, tant que la revue n'est pas faite */
const review = (d: Data, now: string): Finding[] => reviewDue(d, now) ? [{ key: 'rvs' + now.slice(0, 7), level: 'soon', title: 'Faire la revue de la semaine', why: 'Dix minutes : ce qui est fait, ce qui bloque, trois priorités.', page: 'taches', to: 'revue' }] : []
const RANK: Level[] = ['urgent', 'soon', 'info']
export function runAgent(id: AgentId, d: Data, now: string, max = 5): Finding[] {
  if (id === 'fiable') return trust(d, now)
  if (id === 'avant') return [...cash0(d, now), ...ahead(d, now)]
  const all = alerts(d, now)
  if (id !== 'matin') {
    const extra = id === 'ventes' ? [...cash0(d, now), ...sales(d)] : id === 'code' ? tech(d, now) : []
    return [...all.filter(a => AGENTS[id].pages.includes(a.page)).map(from), ...extra].sort((a, b) => RANK.indexOf(a.level) - RANK.indexOf(b.level) || (a.due ?? '9').localeCompare(b.due ?? '9'))
  }
  // Par paliers de conséquence, puis par retard : une panne passe avant une facture, une facture avant un test
  const tier = (f: Finding) => { const k = f.key, t = f.level === 'urgent' ? 0 : 3; return k === 'tz' ? 8.5 - t : /^(dn|sb|dep)/.test(k) ? 9 : k.startsWith('li') ? 8 : k.startsWith('f') && !f.title.startsWith('Payer') && f.due && f.due < now ? 8 : k.startsWith('ssl') ? 7.5 : (f.page === 'amazon' || f.page === 'produits') && f.level === 'urgent' ? 7 : k.startsWith('bg') || k.startsWith('pg') ? 6.5 : f.high ? 6 : f.page === 'taches' || f.page === 'contacts' ? 5.5 - t : f.page === 'infra' || f.page === 'argent' ? 5 - t : f.page === 'code' ? 4 - t : 4.5 - t }
  const w = (f: Finding) => tier(f) * 100 + (f.due ? Math.max(-14, Math.min(30, daysBetween(f.due, now))) : 0), hot = new Set(d.tasks.filter(t => !t.done && t.high).map(t => 't' + t.id)), live = new Set(all.map(a => a.key)), pause = new Set(d.projects.filter(p => p.status === 'pause').map(p => p.id))
  const listed = new Set(all.map(a => a.event).filter(Boolean)), high = d.tasks.filter(t => !t.done && t.wait === undefined && (t.high || t.doing) && !listed.has('t' + t.id) && !(t.from && live.has(t.from)) && !pause.has(t.projectId ?? '')).map((t): Finding => ({ key: 't' + t.id, level: 'soon', title: t.title, why: t.high ? 'Tu l’as marquée prioritaire.' : 'Déjà commencée.', projectId: t.projectId, page: 'taches', due: t.due, high: t.high }))
  return [...unique(all).filter(a => a.level !== 'info').map(from).map(f => hot.has(f.key) ? { ...f, high: true } : f), ...cash0(d, now), ...ahead(d, now), ...review(d, now), ...sales(d), ...high].map(f => ({ f, s: w(f) })).sort((a, b) => b.s - a.s).slice(0, max).map(x => x.f)
}

export const isClaudeKey = (k: string) => /^sk-ant-[\w-]{20,}$/.test(k)
