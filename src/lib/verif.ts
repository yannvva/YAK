import { fold } from './quick.ts'
import { daysBetween } from './logic.ts'
import { dupes } from './people.ts'
import { lastBank } from './bank.ts'
import type { Data } from '../types.ts'
import type { Finding } from './agents.ts'

/*
 * Deux contrôles sans IA.
 * 1. Chaque montant d'une réponse doit venir des données lues, ou s'en déduire par un calcul simple.
 * 2. Les données elles-mêmes : doublons, numéros manquants, dates dépassées, sources trop vieilles.
 */
const NUM = /\d{1,3}(?:[ \u00a0\u202f]\d{3})+(?:[.,]\d{1,2})?|\d+(?:[.,]\d{1,2})?/g
const val = (s: string) => Number(s.replace(/[ \u00a0\u202f]/g, '').replace(',', '.'))
/** Une phrase qui annonce une estimation, un exemple ou une proposition a le droit d'avancer un chiffre */
const SOFT = /environ|estim|exemple|hypothes|propos|conseil|suppos|imagin|vise|objectif|autour de|fourchette|ordre de grandeur|admettons|\bsi (tu|on|le|la|vous)\b|entre \d|à partir de|minimum|maximum|plafond/
export type Checked = { /** montants retrouvés ou recalculés */ ok: number; /** montants sans origine */ odd: string[] }
export function checkAmounts(answer: string, sources: string): Checked {
  const known = new Set<number>(); for (const m of sources.matchAll(NUM)) { const n = val(m[0]); if (Number.isFinite(n)) known.add(Math.round(n * 100)) }
  const all: { t: string; n: number; soft: boolean }[] = []
  let table = false
  for (const line of answer.split(/\n|(?<=[.!?])\s/)) { const soft = SOFT.test(fold(line).replace(/é|è/g, 'e')); table = /^\s*\|/.test(line); const euro = new RegExp(`(${NUM.source})\\s*(k)?\\s*(?:€|euros?\\b)`, 'gi'); for (const m of line.matchAll(euro)) all.push({ t: m[0].trim(), n: Math.round(val(m[1]) * (m[2] ? 1000 : 1) * 100), soft: soft && !table }) }
  const near = (a: number, b: number) => Math.abs(a - b) <= (a % 100 ? 1 : 100), has = (n: number) => known.has(n) || [...known].some(k => near(n, k)), list = [...known].filter(k => k >= 100).slice(0, 400)
  // Somme ou différence de deux chiffres connus, hors taxe et toutes taxes, ou addition de lignes de la réponse
  const derived = (n: number, i: number) => { for (const a of list) { if (known.has(n - a) && n - a >= 100 || known.has(n + a)) return true; if ([1.2, 1.1, 1.055].some(r => near(n, Math.round(a * r)) || near(n, Math.round(a / r)))) return true } const v = all.map(x => x.n); for (let s = 0; s < v.length; s++) { let sum = 0; for (let e = s; e < v.length && e < s + 40; e++) { if (e === i) break; sum += v[e]; if (e > s && near(n, sum)) return true } } return false }
  const odd = new Map<number, string>(); let ok = 0; all.forEach((x, i) => { if (!x.n || has(x.n) || derived(x.n, i)) ok++; else if (!x.soft) odd.set(x.n, x.t) }); return { ok, odd: [...odd.values()].slice(0, 6) }
}
export const FIX = (odd: string[]) => `Contrôle automatique de YAK : ${odd.join(' ; ')} ne se retrouve${odd.length > 1 ? 'nt' : ''} dans aucune donnée lue et ne s'en déduit pas. Corrige ces montants. Si l'un est une estimation, annonce-le avec le mot « estimation » et montre l'opération. Si tu ne sais pas, écris « je ne sais pas ». Rends la réponse complète corrigée, au même format JSON, sans parler de ce contrôle.`

const plural = (n: number, one: string, many: string) => `${n} ${n > 1 ? many : one}`
/** Ce qui rend le suivi faux ou incomplet, à corriger une bonne fois */
export function trust(d: Data, now: string): Finding[] {
  const out: Finding[] = [], idle = new Set(d.projects.filter(p => p.status === 'pause').map(p => p.id)), add = (f: Omit<Finding, 'level'> & { level?: Finding['level'] }) => out.push({ level: 'soon', ...f }), eur = (c: number) => `${(c / 100).toLocaleString('fr-FR', { minimumFractionDigits: c % 100 ? 2 : 0 })} €`
  // La même dépense notée deux fois. Deux ventes égales le même jour sont normales : pour elles, il faut le même numéro.
  const by = new Map<string, typeof d.money>(); for (const m of d.money) { if (m.repeat !== 'none' && m.end && m.end < now) continue; const k = m.ref && m.who ? `r|${m.kind}|${fold(m.ref)}|${fold(m.who)}|${m.amount}` : m.kind === 'expense' ? `${m.repeat === 'none' ? m.date : m.repeat}|${m.amount}|${fold(m.label)}|${m.projectId ?? ''}` : ''; if (k) by.set(k, [...(by.get(k) ?? []), m]) }
  for (const l of by.values()) if (l.length > 1) { const m = l[0]; add({ key: 'q2' + m.id, title: `${m.repeat !== 'none' ? 'Abonnement' : 'Mouvement'} noté ${l.length} fois : ${m.label}, ${eur(m.amount)}`, why: 'Tes totaux comptent peut-être ce montant en trop.', projectId: m.projectId, page: 'argent' }) }
  // Numérotation des factures : continue, par société et par année
  const co = (id?: string) => d.projects.find(p => p.id === id)?.companyId ?? '', series = new Map<string, Set<number>>(); for (const x of [...d.items.filter(i => i.type === 'piece' && !i.got).map(i => ({ ref: i.ref, p: i.projectId })), ...d.money.filter(m => m.kind === 'income').map(m => ({ ref: m.ref, p: m.projectId }))]) { const m = x.ref?.match(/^(F-\d{4})-(\d+)$/); if (m) { const k = `${co(x.p)}|${m[1]}`; series.set(k, (series.get(k) ?? new Set()).add(+m[2])) } }
  for (const [k, s] of series) { const top = Math.max(...s), low = Math.min(...s), miss = top - low < 500 ? Array.from({ length: top - low }, (_, i) => low + i).filter(n => !s.has(n)) : []; if (miss.length) { const [c, f] = k.split('|'); add({ key: 'qn' + k, title: `Numéro de facture manquant : ${miss.slice(0, 3).map(n => `${f}-${String(n).padStart(3, '0')}`).join(', ')}${miss.length > 3 ? '…' : ''}`, why: `${d.companies.find(x => x.id === c)?.name ?? 'Tes factures'} : la numérotation doit être continue. Retrouve la pièce ou garde la raison du trou.`, page: 'argent', to: 'devis' }) } }
  const nodue = d.money.filter(m => m.open && !m.due); if (nodue.length) add({ key: 'qd', title: `${plural(nodue.length, 'facture', 'factures')} sans date limite`, why: `YAK ne peut pas te prévenir d’un retard : ${nodue.slice(0, 3).map(m => m.label).join(', ')}.`, page: 'argent', projectId: nodue.length === 1 ? nodue[0].projectId : undefined })
  const from = `${+now.slice(0, 4) - (now.slice(5) < '02-01' ? 1 : 0)}-01-01`, bare = d.money.filter(m => m.kind === 'expense' && m.repeat === 'none' && !m.open && !m.doc && m.date >= from && m.date <= now); if (bare.length) add({ key: 'qj', level: bare.length >= 5 ? 'soon' : 'info', title: `${plural(bare.length, 'dépense', 'dépenses')} sans justificatif cette année`, why: `${eur(bare.reduce((n, m) => n + m.amount, 0))} au total. Ton comptable les demandera.`, page: 'argent' })
  const free = d.money.filter(m => !d.projects.some(p => p.id === m.projectId)).length; if (free >= 3) add({ key: 'qp', level: 'info', title: `${free} mouvements sans projet`, why: 'Le résultat de chaque projet est incomplet sans eux.', page: 'argent' })
  const lb = lastBank(d.money); if (lb && daysBetween(lb, now) > 35) add({ key: 'qb', title: `Dernier relevé bancaire : il y a ${daysBetween(lb, now)} jours`, why: 'Importe le suivant pour repérer les factures payées et les dépenses oubliées.', page: 'argent', to: 'argent/releve' })
  const twin = dupes(d.contacts); if (twin.length) add({ key: 'qc', title: `${plural(twin.length, 'contact', 'contacts')} en double`, why: `${twin.slice(0, 3).map(g => g[0].name).join(', ')}. « Réunir » garde toutes les informations.`, page: 'contacts', to: 'contacts' })
  const open = d.tasks.filter(t => !t.done && !idle.has(t.projectId ?? '')), old = open.filter(t => t.due && daysBetween(t.due, now) > 30), lost = open.filter(t => !t.due && !t.high && !t.doing && t.wait === undefined && daysBetween(t.createdAt.slice(0, 10), now) > 60)
  if (old.length) add({ key: 'qo', title: `${plural(old.length, 'tâche', 'tâches')} en retard de plus d’un mois`, why: `${old.slice(0, 3).map(t => t.title).join(', ')}. Une date que l’on ignore n’aide plus : reporte ou supprime.`, page: 'taches' }); if (lost.length >= 3) add({ key: 'ql', level: 'info', title: `${lost.length} tâches oubliées depuis deux mois`, why: 'Sans date ni priorité. Date celles qui comptent, supprime les autres.', page: 'taches' })
  for (const p of d.projects) if (!idle.has(p.id) && !p.by) {
    const c = d.checks.find(x => x.id === p.id), n = c && daysBetween(c.checkedAt.slice(0, 10), now); if (p.url && n && n >= 3) add({ key: 'qs' + p.id, title: `Site non testé depuis ${n} jours`, why: '« Mettre à jour » relit toutes les sources du projet.', projectId: p.id, page: 'site' })
    const g = d.sync.find(x => x.id === 'gh-' + p.id), k = g && daysBetween(g.at.slice(0, 10), now); if (k && k >= 5) add({ key: 'qg' + p.id, level: 'info', title: `GitHub non lu depuis ${k} jours`, why: 'Les bugs et mises en ligne affichés datent.', projectId: p.id, page: 'code' })
    const f = d.items.filter(i => i.type === 'reseau' && i.projectId === p.id && i.state === 'actif' && i.log?.length && daysBetween(i.log.at(-1)![0], now) > 10); if (f.length) add({ key: 'qf' + p.id, level: 'info', title: 'Abonnés non relevés depuis plus de 10 jours', why: 'Les gains par semaine et par mois deviennent faux.', projectId: p.id, page: 'reseaux' })
  }
  const rank = { urgent: 0, soon: 1, info: 2 }; return out.sort((a, b) => rank[a.level] - rank[b.level])
}
