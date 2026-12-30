import { type Coll, auditFor, ITEM_PAGE, pagesOf, type Data, type Money, type Page, type Project, type Repeat, type Task } from '../types.ts'

const p2 = (n: number) => String(n).padStart(2, '0')
export const iso = (d: Date) => `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`
export const today = () => iso(new Date())
export const parse = (s: string) => { const [y, m, d] = s.slice(0, 10).split('-').map(Number); return new Date(y, m - 1, d) }
export const addDays = (s: string, n: number) => { const d = parse(s); d.setDate(d.getDate() + n); return iso(d) }
export const daysBetween = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5)

/** Ajoute des mois en restant sur le dernier jour quand le mois est plus court (31 janv. + 1 = 28 févr.) */
export function addMonths(s: string, n: number) {
  const d = parse(s)
  const last = new Date(d.getFullYear(), d.getMonth() + n + 1, 0).getDate()
  return iso(new Date(d.getFullYear(), d.getMonth() + n, Math.min(d.getDate(), last)))
}
const STEP: Record<Repeat, number> = { none: 0, monthly: 1, quarterly: 3, yearly: 12 }

/** Toutes les dates d'un mouvement entre from et to inclus */
export function occurrences(m: Pick<Money, 'date' | 'repeat' | 'end' | 'anchor'>, from: string, to: string): string[] {
  const step = STEP[m.repeat]
  const stop = m.end && m.end < to ? m.end : to
  if (!step) return m.date >= from && m.date <= stop ? [m.date] : []
  const base = m.anchor && m.anchor <= m.date ? m.anchor : m.date, a = parse(base), b = parse(from)
  let k = Math.max(0, Math.floor(((b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth()) / step) - 1)
  const out: string[] = []
  for (; ; k++) {
    const d = addMonths(base, k * step)
    if (d > stop) return out
    if (d >= from && d >= m.date) out.push(d)
  }
}
export const monthRange = (month: string) => [`${month}-01`, addDays(addMonths(`${month}-01`, 1), -1)] as const

export function totals(money: Money[], from: string, to: string, projectId?: string) {
  let income = 0, expense = 0
  for (const m of money) {
    if (m.open || projectId !== undefined && (m.projectId ?? '') !== projectId) continue
    const sum = m.amount * occurrences(m, from, to).length
    if (m.kind === 'income') income += sum; else expense += sum
  }
  return { income, expense, net: income - expense }
}
/** Coût mensuel moyen des dépenses récurrentes encore actives */
export const monthlyCost = (money: Money[], now: string) =>
  money.filter(m => m.kind === 'expense' && m.repeat !== 'none' && m.date <= now && (!m.end || m.end >= now)).reduce((s, m) => s + m.amount / STEP[m.repeat], 0)

/** Date suivante d'une échéance récurrente, une période à la fois ; anchor garde le jour d'origine (le 31) */
export function nextDate(date: string, repeat: Repeat, anchor = date) {
  if (!/^\d{4}-\d{2}-\d{2}/.test(date) || !STEP[repeat]) return '9999-12-31' // date illisible : ne jamais tourner sans fin
  const from = anchor <= date ? anchor : date
  let k = 1, d = addMonths(from, STEP[repeat])
  while (d <= date) d = addMonths(from, STEP[repeat] * ++k)
  return d
}

/** Prochaine date d'une tâche qui se répète, toujours après aujourd'hui */
export function nextTask(t: Task, now: string) {
  let d = t.due ?? now
  do d = t.repeat === 'monthly' ? nextDate(d, 'monthly', t.anchor) : addDays(d, t.repeat === 'daily' ? 1 : 7); while (d <= now)
  return d
}

export function parseAmount(s: string): number | null {
  // « 1 250 », « 1.250 » et « 1.250,00 » valent 1 250 ; « 45,0045 » ou « 1e5 » sont refusés plutôt que devinés
  let t = s.replace(/[\s\u202f\u00a0€]/g, ''); if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(t)) t = t.replace(/\./g, ''); else if (/^\d{1,3}(,\d{3})+\.\d{1,2}$/.test(t)) t = t.replace(/,/g, '')
  if (!/^\d+([.,]\d{0,2})?$/.test(t)) return null
  const n = Number(t.replace(',', '.')); return n <= 1e9 ? Math.round(n * 100) : null
}
/** Accepte « monsite.fr », refuse tout ce qui n'est pas http(s) */
export function safeUrl(s?: string): string | undefined {
  if (!s?.trim()) return
  const t = s.trim()
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:(?!\d)/i.test(t) ? t : `https://${t}`)
    return /^https?:$/.test(u.protocol) && !u.username && !u.password && u.hostname.includes('.') ? u.href : undefined
  } catch { return }
}
export const hostOf = (s?: string) => { const u = safeUrl(s); return u ? new URL(u).hostname.replace(/^www\./, '') : '' }

export type Event = { key: string; date: string; title: string; kind: 'deadline' | 'task' | 'payment' | 'domain' | 'chantier' | 'secret' | 'backup' | 'kbis' | 'litige' | 'invoice' | 'achat' | 'mail' | 'post' | 'doc' | 'rdv' | 'materiel'; /** rendez-vous */ at?: string; dur?: number; place?: string; projectId?: string; id: string; amount?: number; /** répétition à venir : à voir, pas encore à cocher */ later?: boolean }

/** Tout ce qui arrive (ou est en retard), tous projets confondus */
const agenda = new WeakMap<Data, Map<string, Event[]>>()
export function events(d: Data, from: string, to: string): Event[] {
  let m = agenda.get(d); if (!m) agenda.set(d, m = new Map()); const k = from + to; let l = m.get(k); if (!l) m.set(k, l = findEvents(d, from, to)); return l.slice()
}
function findEvents(d: Data, from: string, to: string): Event[] {
  const out: Event[] = []
  for (const x of d.deadlines) if (!x.done && x.repeat !== 'none') for (let n = nextDate(x.date, x.repeat, x.anchor); n <= to; n = nextDate(n, x.repeat, x.anchor)) if (n >= from) out.push({ key: 'd' + x.id + n, id: x.id, date: n, title: x.title, kind: 'deadline', projectId: x.projectId, later: true })
  for (const x of d.deadlines) if (!x.done && x.date <= to) out.push({ key: 'd' + x.id, id: x.id, date: x.date, title: x.title, kind: 'deadline', projectId: x.projectId })
  for (const x of d.tasks) if (!x.done && x.due && x.due <= to) out.push({ key: 't' + x.id, id: x.id, date: x.due, title: x.title, kind: 'task', projectId: x.projectId })
  for (const x of d.tasks) if (!x.done && x.due && x.repeat && x.repeat !== 'none') { let n = x.due, k = 0; while (k++ < 400 && (n = nextTask({ ...x, due: n }, n)) <= to) if (n >= from) out.push({ key: 't' + x.id + n, id: x.id, date: n, title: x.title, kind: 'task', projectId: x.projectId, later: true }) }
  for (const x of d.docs) if (x.expires && x.expires <= to) out.push({ key: 'o' + x.id, id: x.id, date: x.expires, title: `Renouveler : ${x.title}`, kind: 'doc', projectId: x.projectId })
  for (const x of d.money) if (x.kind === 'expense' && x.repeat !== 'none')
    for (const o of occurrences(x, from, to)) out.push({ key: 'm' + x.id + o, id: x.id, date: o, title: x.label, kind: 'payment', projectId: x.projectId, amount: x.amount })
  for (const x of d.money) if (x.open) { const due = x.due ?? addDays(x.date, 30); if (due <= to) out.push({ key: 'f' + x.id, id: x.id, date: due, title: `${x.kind === 'income' ? 'Encaisser' : 'Payer'} : ${x.label}${x.who ? `, ${x.who}` : ''}`, kind: 'invoice', projectId: x.projectId, amount: x.amount }) }
  for (const x of d.items) if (x.type === 'chantier' && x.end && x.state !== 'clos' && x.end <= to) out.push({ key: 'i' + x.id, id: x.id, date: x.end, title: `Fin de chantier : ${x.title}`, kind: 'chantier', projectId: x.projectId })
  for (const x of d.follows) if (x.kind === 'suivi' && x.state !== 'fait' && x.due && x.due <= to) out.push({ key: 'w' + x.id, id: x.id, date: x.due, title: `${x.state === 'attente' ? 'Relancer' : 'Répondre à'} ${x.from || x.mail} : ${x.subject || 'sans objet'}`, kind: 'mail', projectId: x.projectId })
  for (const x of d.items) if (x.type === 'post' && x.state !== 'publie' && x.start && x.start <= to) out.push({ key: 'p' + x.id, id: x.id, date: x.start, title: `Publier : ${x.title}`, kind: 'post', projectId: x.projectId })
  for (const x of d.items) if (x.type === 'achat' && x.end && (x.state === 'commande' || x.state === 'route') && x.end <= to) out.push({ key: 'h' + x.id, id: x.id, date: x.end, title: `Réception prévue : ${x.title}`, kind: 'achat', projectId: x.projectId, amount: x.amount })
  for (const x of d.items) if (x.type === 'base' && d.projects.find(p => p.id === x.projectId)?.status !== 'pause' && x.every && x.state !== 'arret') { const next = x.backup ? addDays(x.backup, x.every) : x.createdAt.slice(0, 10); if (next <= to) out.push({ key: 'b' + x.id, id: x.id, date: next, title: `Sauvegarder ${x.title}`, kind: 'backup', projectId: x.projectId }) }
  for (const x of d.items) if (x.type === 'rdv' && x.state === 'prevu' && x.start && x.start >= from && x.start <= to) out.push({ key: 'r' + x.id, id: x.id, date: x.start, title: `${x.at ? x.at.replace(':', ' h ') + ' : ' : ''}${x.title}`, kind: 'rdv', projectId: x.projectId, at: x.at, dur: x.dur, place: x.place })
  for (const x of d.items) if (x.type === 'materiel' && x.state !== 'arret') { if (x.every) { const n = addDays(x.backup ?? x.createdAt.slice(0, 10), x.every); if (n <= to) out.push({ key: 'e' + x.id, id: x.id, date: n, title: `Entretien : ${x.title}`, kind: 'materiel', projectId: x.projectId }) } if (x.end && x.end >= from && x.end <= to) out.push({ key: 'g' + x.id, id: x.id, date: x.end, title: `Fin de garantie : ${x.title}`, kind: 'materiel', projectId: x.projectId }) }
  for (const s of d.sync) for (const x of s.sales?.live ? s.sales.disputes : []) if (x.due && x.due.slice(0, 10) <= to) out.push({ key: 'li' + x.id, id: x.id, date: x.due.slice(0, 10), title: 'Répondre au litige Stripe', kind: 'litige', projectId: s.projectId })
  for (const c of d.companies) if (c.kbisDate) { const end = addMonths(c.kbisDate, 3); if (end <= to) out.push({ key: 'k' + c.id, id: c.id, date: end, title: `Renouveler le Kbis de ${c.name}`, kind: 'kbis', projectId: d.projects.find(p => p.companyId === c.id)?.id }) }
  for (const x of d.secrets) if (x.expires && x.expires <= to) out.push({ key: 's' + x.id, id: x.id, date: x.expires, title: `Renouveler l’accès ${x.label}`, kind: 'secret', projectId: x.projectId })
  for (const c of d.checks) if (c.domainExpires && c.domainExpires.slice(0, 10) <= to && d.projects.some(p => p.id === c.id && p.status !== 'pause' && safeUrl(p.url) === safeUrl(c.url)))
    out.push({ key: 'c' + c.id, id: c.id, date: c.domainExpires.slice(0, 10), title: `Le domaine ${hostOf(c.url)} expire`, kind: 'domain', projectId: c.id })
  return out.sort((a, b) => a.date.localeCompare(b.date) || (a.at ?? '99').localeCompare(b.at ?? '99'))
}

const fmts = new Map<string, Intl.DateTimeFormat>()
/** Même résultat que toLocaleString, sans reconstruire le format à chaque ligne */
export const frDate = (d: Date, o: Intl.DateTimeFormatOptions) => { const k = JSON.stringify(o); let f = fmts.get(k); if (!f) fmts.set(k, f = new Intl.DateTimeFormat('fr-FR', o)); return f.format(d) }
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()
/** Attend les écritures, mais pas au-delà de 6 secondes hors ligne : elles sont déjà en file et partiront au retour du réseau */
export const landed = (jobs: Promise<unknown>[]) => Promise.race([Promise.all(jobs), new Promise((ok, ko) => setTimeout(() => navigator.onLine ? Promise.all(jobs).then(ok, ko) : ok(0), 6000))])
export type Hit = { secret?: string; url?: string; key: string; type: string; title: string; sub: string; projectId?: string; page: string; /** fiche à ouvrir directement */ coll?: Coll; id?: string }
// Les textes déjà préparés ne le sont pas de nouveau à chaque lettre tapée
let texts = new Map<string, string>()
const folded = (s: string) => { let f = texts.get(s); if (f === undefined) { if (texts.size > 40_000) texts = new Map(); texts.set(s, f = fold(s)) } return f }
export function search(d: Data, q: string): Hit[] {
  const words = fold(q).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const name = (id?: string) => d.projects.find(p => p.id === id)?.name ?? 'Sans projet'
  const hit = (...s: (string | undefined)[]) => { const t = folded(s.filter(Boolean).join(' ')); const flat = t.replace(/[\s.]+/g, ''); return words.every(w => t.includes(w) || /^\d{6,}$/.test(w) && flat.includes(w)) }
  const out: Hit[] = []
  for (const p of d.projects) if (hit(p.name, p.url, p.description, p.company, p.siret, p.repo, p.stack, p.host, p.registrar, p.notes, ...(p.links ?? []).map(l => l.label))) out.push({ key: p.id, type: 'Projet', title: p.name, sub: hostOf(p.url), projectId: p.id, page: 'projet/' + p.id })
  const add = (coll: Coll, type: string, page: string, id: string, title: string, pid?: string, extra?: string) => { if (hit(title, extra, pid && name(pid))) out.push({ key: type + id, type, title, sub: name(pid), projectId: pid, page, coll, id }) }
  d.tasks.filter(t => !t.done).forEach(t => add('tasks', 'Tâche', 'taches', t.id, t.title, t.projectId, `${t.note ?? ''} ${t.wait ?? ''} ${t.steps?.map(s => s.t).join(' ') ?? ''}`))
  d.deadlines.filter(t => !t.done).forEach(t => add('deadlines', 'Échéance', 'echeances', t.id, t.title, t.projectId, t.category))
  d.money.forEach(t => add('money', t.open ? 'Facture' : 'Argent', t.open ? 'argent/factures' : 'argent', t.id, t.label, t.projectId, `${t.who ?? ''} ${t.ref ?? ''}`))
  d.docs.forEach(t => add('docs', 'Document', 'documents', t.id, t.title, t.projectId, t.category))
  d.contacts.forEach(t => add('contacts', 'Contact', 'contacts', t.id, t.name, t.projectId, `${t.org ?? ''} ${t.role ?? ''} ${t.email ?? ''} ${t.phone ?? ''}`))
  d.items.filter(t => t.type !== 'avis' && t.type !== 'revue' && !(t.type === 'retour' && t.from === 'mail')).forEach(t => add('items', { chantier: 'Chantier', produit: 'Produit', fonction: 'Fonction', env: 'Environnement', base: 'Base de données', service: 'Service', commande: 'Commande', bug: 'Bug', offre: 'Produit Amazon', achat: 'Achat fournisseur', reseau: 'Réseau social', post: 'Publication', rdv: 'Rendez-vous', piece: 'Devis ou facture', materiel: 'Matériel', flux: 'Automatisation', evenement: 'Événement', regle: 'Règle', avis: 'Proposition', procedure: 'Procédure', objectif: 'Objectif', revue: 'Revue', retour: 'Avis client' }[t.type], { flux: 'flux', regle: 'valider/regles', avis: 'valider', procedure: 'taches', objectif: 'objectifs', revue: 'revue', retour: 'service' }[t.type as string] ??( t.type === 'evenement' ? 'flux/evenements' : t.projectId ? `projet/${t.projectId}/${ITEM_PAGE[t.type]}` : 'accueil'), t.id, t.title, t.projectId, `${t.client ?? ''} ${t.place ?? ''} ${t.note ?? ''} ${t.asin ?? ''} ${t.sku ?? ''} ${t.ref ?? ''}`))
  d.notes.forEach(t => add('notes', 'Note', t.projectId ? `projet/${t.projectId}/notes` : 'accueil', t.id, t.title || 'Sans titre', t.projectId, t.body))
  d.companies.forEach(t => { if (hit(t.name, t.siren, t.siret, t.manager)) out.push({ key: t.id, type: 'Société', title: t.name, sub: t.siren ?? '', page: 'societes' }) })
  d.mailboxes.forEach(t => add('mailboxes', 'E-mail', 'emails', t.id, t.address, t.projectId, t.usage))
  for (const t of d.secrets) if (hit(t.label, t.handle, t.net, t.projectId && name(t.projectId))) out.unshift({ key: t.id, type: 'Accès', title: t.label, sub: name(t.projectId), page: 'coffre', secret: t.id })
  return out.slice(0, 30)
}

/** Une adresse ou un simple nom par ligne ; ignore les doublons et les projets déjà présents */
export function parseSites(text: string, existing: Project[]) {
  const seen = new Set(existing.map(p => hostOf(p.url)).filter(Boolean))
  const names = new Set(existing.map(p => fold(p.name)))
  const ok: { name: string; url?: string }[] = [], bad: string[] = []
  for (const raw of text.split(/[\n,;]+/).map(s => s.trim()).filter(Boolean)) {
    const url = safeUrl(raw), h = hostOf(raw)
    if (!url) {
      if (/[.:/@]/.test(raw)) bad.push(raw)
      else if (!names.has(fold(raw))) { names.add(fold(raw)); ok.push({ name: raw }) }
      continue
    }
    if (seen.has(h)) continue
    seen.add(h)
    const n = h.split('.')[0]
    ok.push({ name: n[0].toUpperCase() + n.slice(1), url })
  }
  return { ok, bad }
}

/** Revenus et dépenses des n derniers mois, mois en cours compris */
export function history(money: Money[], now: string, n: number, projectId?: string) {
  return Array.from({ length: n }, (_, i) => {
    const month = addMonths(now.slice(0, 7) + '-01', i - n + 1).slice(0, 7)
    return { month, ...totals(money, ...monthRange(month), projectId) }
  })
}
/** Semaines complètes (lundi à dimanche) qui couvrent un mois */
export function calendar(month: string): string[] {
  const [a, z] = monthRange(month), wd = (parse(a).getDay() + 6) % 7, start = addDays(a, -wd)
  return Array.from({ length: Math.ceil((wd + parse(z).getDate()) / 7) * 7 }, (_, i) => addDays(start, i))
}
export type Todo = { key: string; text: string; page: Page | 'modifier' }
/** Points d'un dossier complet, selon ses pages ; done vaut true quand c'est fait ou sans objet */
export function checklist(p: Project, d: Data): (Todo & { done: boolean })[] {
  const on = pagesOf(p), mine = (r: { projectId?: string }[]) => r.some(x => x.projectId === p.id), out: (Todo & { done: boolean })[] = []
  const need = (bad: boolean, text: string, page: Todo['page']) => { const key = text.replace(/ \(.*/, ''); if ((page === 'modifier' || on.includes(page))) out.push({ text, page, key, done: !bad || !!p.skip?.includes(key) }) }
  need(!p.url && on.includes('site'), 'Ajouter l’adresse du site', 'modifier')
  need(!p.admin && !p.links?.length && !p.supabase, 'Configurer les raccourcis', 'modifier')
  need(!p.drive, 'Associer le dossier Google Drive', 'modifier')
  need(!d.companies.some(c => c.id === p.companyId), 'Relier la société et son Kbis', 'societe')
  need(!p.goal, 'Fixer un objectif de revenus', 'modifier')
  need(!p.repo, 'Relier le dépôt GitHub', 'code')
  need(!d.items.some(i => i.projectId === p.id && i.type === 'reseau') && on.length > 0, 'Suivre un réseau social', 'reseaux')
  need(!d.sync.some(s => s.id === 'st-' + p.id) && !d.secrets.some(s => s.id === 'cx-stripe-' + p.id), 'Relier Stripe', 'ventes')
  need(!mine(d.secrets), 'Ranger un premier accès', 'acces')
  need(!mine(d.contacts), 'Ajouter un premier contact', 'contacts')
  need(!mine(d.mailboxes), 'Ajouter l’adresse e-mail du projet', 'contacts')
  need(!mine(d.docs), 'Ranger un premier document', 'fichiers')
  const total = auditFor(p).reduce((s, g) => s + g.items.length, 0), ok = auditFor(p).flatMap(g => g.items).filter(([k]) => p.audit?.includes(k)).length
  if (p.url) need(ok < total, `Contrôler le site (${ok} sur ${total})`, 'site')
  return out
}
export const missing = (p: Project, d: Data): Todo[] => checklist(p, d).filter(x => !x.done)

/** « il y a 2 h » */
export function ago(at: string, now = Date.now()) {
  const m = Math.max(0, Math.round((now - new Date(at).getTime()) / 6e4))
  if (m < 1) return 'à l’instant'
  if (m < 60) return `il y a ${m} min`
  if (m < 1440) return `il y a ${Math.floor(m / 60)} h`
  const d = Math.floor(m / 1440)
  return d === 1 ? 'hier' : d < 60 ? `il y a ${d} jours` : `il y a ${Math.floor(d / 30)} mois`
}
