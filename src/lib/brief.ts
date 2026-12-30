import { ENVS, KINDS, STATES, STATUS, type Data, type Part, type Project } from '../types.ts'
import { addDays, ago, events, monthRange, totals } from './logic.ts'
import { alerts, LEVELS } from './alerts.ts'
import { reorder, unit } from './amazon.ts'
import { cash, REASON } from './stripe.ts'
import { dueOf, lateDays, openBills } from './invoice.ts'
import { redact } from './clean.ts'
import { ahead, fmtGoal, hm, paceOf, spentAll } from './mesure.ts'
import { launches } from './services.ts'

export type Section = { key: Part; title: string; lines: string[] }
export const PARTS: Record<Part, string> = { alertes: 'Alertes', societe: 'Société', liens: 'Liens', taches: 'Tâches', calendrier: 'Calendrier', argent: 'Argent et factures', ventes: 'Ventes Stripe', code: 'Code', fiches: 'Fiches métier', contacts: 'Noms des contacts', acces: 'Noms des accès', notes: 'Notes' }
export const headOf = (p: Project) => `# ${p.name}\n${KINDS[p.kind ?? 'site'].label}, ${STATUS[p.status].toLowerCase()}.${p.description ? ` ${p.description}.` : ''}`
/** Un dossier découpé en parties, pour n'envoyer que l'utile. Jamais de secret, ni d'e-mail ou de téléphone de contact. */
export function sections(p: Project, d: Data, now: string): Section[] {
  const mine = <T extends { projectId?: string }>(r: T[]) => r.filter(x => p.id ? x.projectId === p.id : !d.projects.some(y => y.id === x.projectId)), eur = (c: number) => `${(c / 100).toFixed(2).replace('.', ',')} €`, out: Section[] = []
  const sec = (key: Part, title: string, l: (string | false | null | undefined)[]) => { const k = l.filter((x): x is string => !!x); if (k.length) out.push({ key, title, lines: k }) }
  const c = d.companies.find(x => x.id === p.companyId), g = d.sync.find(x => x.id === 'gh-' + p.id)?.github, t = totals(d.money, ...monthRange(now.slice(0, 7)), p.id)
  const chk = d.checks.find(x => x.id === p.id), money = (c: number) => eur(c)
  sec('alertes', 'Alertes', [chk && `Site ${chk.ok ? 'en ligne' : `en panne${chk.error ? `, ${chk.error}` : ''}`}${chk.ms ? `, réponse en ${chk.ms} ms` : ''}`, ...mine(alerts(d, now)).map(a => `${LEVELS[a.level]} : ${a.text}${a.date ? ` (${a.date})` : ''}`)])
  sec('societe', 'Société', c ? [`${c.name}${c.legal ? `, ${c.legal}` : ''}`, c.siren && `SIREN ${c.siren}`, c.kbisDate && `Kbis du ${c.kbisDate}`] : [p.company])
  sec('liens', 'Liens', launches(p).map(l => { const u = new URL(l.url); return `${l.label} : ${u.origin}${u.pathname}` }))
  sec('taches', 'Tâches ouvertes', mine(d.tasks).filter(x => !x.done).map(x => `${x.title}${x.high ? ' (prioritaire)' : ''}${x.wait !== undefined ? ` (en attente${x.wait ? ` : ${x.wait}` : ''})` : x.doing ? ' (en cours)' : ''}${x.due ? `, pour le ${x.due}` : ''}${x.steps?.length ? `, ${x.steps.filter(s => s.ok).length} étapes faites sur ${x.steps.length}` : ''}${x.note ? `. ${x.note.slice(0, 160)}` : ''}`))
  sec('calendrier', 'Calendrier, 60 jours', mine(events(d, now, addDays(now, 60))).filter(e => e.kind !== 'task').map(e => `${e.date} : ${e.title}`))
  sec('argent', 'Argent ce mois-ci', [`Revenus ${eur(t.income)}, dépenses ${eur(t.expense)}, résultat ${eur(t.net)}`, !!p.goal && `Objectif ${eur(p.goal)}`, ...mine(openBills(d)).map(m => `${m.kind === 'income' ? 'À encaisser' : 'À payer'} : ${m.label}${m.ref ? `, facture ${m.ref}` : ''}${m.who ? `, ${m.who}` : ''}, ${eur(m.amount)}, prévu le ${dueOf(m)}${lateDays(m, now) ? `, en retard de ${lateDays(m, now)} jours` : ''}${m.chased ? `, relancé le ${m.chased}` : ''}`)])
  const s = d.sync.find(x => x.id === 'st-' + p.id)?.sales
  if (s && !s.live) sec('ventes', 'Ventes Stripe', ['Mode test : aucune vente réelle'])
  else if (s) sec('ventes', 'Ventes Stripe', [`30 jours : ${cash(s.d30, s.currency)} pour ${s.n30} paiements${s.prev30 > 0 && !s.partial ? `, contre ${cash(s.prev30, s.currency)} les 30 jours d’avant` : ''}`, `Remboursé : ${cash(s.refunds30, s.currency)}`, ...s.disputes.map(x => `Litige à traiter : ${cash(x.amount, x.currency)}${x.reason ? `, motif ${REASON[x.reason] ?? x.reason}` : ''}${x.due ? `, réponse avant le ${x.due.slice(0, 10)}` : ''}`)])
  if (g) sec('code', 'Code', [`Dépôt ${g.repo}, branche ${g.branch}${g.language ? `, ${g.language}` : ''}`, `Dernier push ${ago(g.pushedAt)}`, !!g.run && `Tests : ${g.run.result ?? g.run.status}`, ...g.commits.slice(0, 5).map(x => `Commit ${x.sha} : ${x.msg}`), ...(g.issues ?? []).slice(0, 10).map(x => `Problème #${x.n} : ${x.title}`)])
  sec('fiches', 'Fiches', mine(d.items).filter(i => !['commande', 'regle', 'avis', 'procedure', 'objectif', 'revue'].includes(i.type) && !(i.type === 'bug' && i.state === 'corrige')).map(i => `${i.type === 'bug' ? 'Bug : ' : ''}${i.title} : ${STATES[i.type][i.state] ?? i.state}${i.env ? `, ${ENVS[i.env].toLowerCase()}` : ''}${i.price ? `, prix ${money(i.price)}` : ''}${i.cost ? `, coût ${money(i.cost)}` : ''}${i.stock !== undefined ? `, stock ${i.stock}` : ''}${i.net ? `, ${i.handle ?? ''}${i.fans !== undefined ? ` ${i.fans} abonnés` : ''}${i.last ? `, dernière publication ${i.last}` : ''}` : ''}${i.type === 'post' && i.start ? `, à publier le ${i.start}` : ''}${i.type === 'bug' && i.note ? `, ${i.note.slice(0, 200)}` : ''}${i.type === 'offre' ? `${i.sold !== undefined ? `, ${i.sold} vendus en 30 jours` : ''}${i.way ? `, ${i.way} en route` : ''}${unit(i)?.known ? `, gain net ${eur(unit(i)!.net)} par unité` : ''}${reorder(i, d.items) ? `, à recommander : ${reorder(i, d.items)}` : ''}` : ''}${i.qty ? `, ${i.qty} unités` : ''}${i.type === 'achat' && i.end ? `, arrivée ${i.end}` : ''}${i.progress !== undefined ? `, ${i.progress} %` : ''}`))
  sec('alertes', 'Objectifs et prévisions', [...mine(d.items).filter(i => i.type === 'objectif' && i.state === 'actif' && i.goal).map(i => { const x = paceOf(i, d, now); return `${i.title} : ${fmtGoal(i.goal!, x.cur)} sur ${fmtGoal(i.goal!, i.goal!.target)}${i.end ? ` pour le ${i.end}` : ''}, il faudrait ${fmtGoal(i.goal!, x.due)} aujourd'hui${x.end !== undefined ? `, à ce rythme ${fmtGoal(i.goal!, x.end)} à la fin` : ''}` }), ...ahead(d, now).filter(x => x.projectId === p.id).map(x => `Prévision : ${x.title}. ${x.why}`), (m => m ? `Temps noté sur 30 jours : ${hm(m)}` : '')(spentAll(mine(d.tasks), addDays(now, -29), now))])
  sec('contacts', 'Contacts', mine(d.contacts).map(x => `${x.name}${x.role ? `, ${x.role}` : ''}`))
  sec('acces', 'Accès disponibles (valeurs non incluses)', mine(d.secrets).map(s => s.label))
  sec('notes', 'Notes', [p.notes?.slice(0, 1500), ...mine(d.notes).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)).slice(0, 6).map(n => `${n.title || 'Sans titre'} : ${n.body.slice(0, 1500)}`)])
  // Dernier filtre : un mot de passe noté par erreur ne sort jamais d'ici
  return out.map(s => ({ ...s, lines: s.key === 'liens' ? s.lines : s.lines.map(redact) }))
}
export const print = (s: Section) => `## ${s.title}\n${s.lines.map(x => `- ${x}`).join('\n')}`
/** Fiche complète en texte, à coller dans un assistant ; les notes restent ici */
export const brief = (p: Project, d: Data, now: string) => [`${headOf(p)} Fiche du ${now}.`, ...sections(p, d, now).filter(s => s.key !== 'notes').map(print)].join('\n\n') + '\n'
