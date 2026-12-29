import { num } from './amazon.ts'
import { toDate } from './importer.ts'
import { addDays, nextDate, nextTask } from './logic.ts'
import { fold } from './quick.ts'
import type { Coll, Data, Item, Money, Task } from '../types.ts'

/** Le calendrier dans un tableau : mêmes colonnes à l'export et à l'import, pour modifier dans Excel puis revenir sans doublon */
export type CalType = 'tache' | 'rdv' | 'echeance' | 'post' | 'chantier' | 'livraison' | 'payer' | 'encaisser'
export const CAL_TYPES: Record<CalType, string> = { tache: 'Tâche', rdv: 'Rendez-vous', echeance: 'Échéance', post: 'Publication', chantier: 'Chantier', livraison: 'Livraison', payer: 'Facture à payer', encaisser: 'Facture à encaisser' }
export type Key = 'type' | 'project' | 'title' | 'date' | 'at' | 'dur' | 'end' | 'place' | 'who' | 'high' | 'state' | 'repeat' | 'amount' | 'note' | 'ref'
export const CAL_COLS: [Key, string, RegExp][] = [
  ['type', 'Type', /^(type|categorie|nature)$/], ['project', 'Projet', /^(projet|project|dossier|site)$/], ['title', 'Titre', /^(titre|objet|intitule|libelle|evenement|tache|nom|sujet|quoi)$/], ['date', 'Date', /^(date|le|jour|date de debut|debut|date limite)$/],
  ['at', 'Heure', /^(heure|heure de debut|a)$/], ['dur', 'Durée (min)', /^duree/], ['end', 'Date de fin', /^(date de fin|fin)$/], ['place', 'Lieu', /^(lieu|adresse|ville|lien|lieu ou lien)$/], ['who', 'Avec qui', /^(avec qui|avec|qui|client|contact|responsable|personne|fournisseur)$/],
  ['high', 'Priorité', /^priorit|^urgent/], ['state', 'État', /^(etat|statut|status)$/], ['repeat', 'Répétition', /^(repetition|recurrence|repeter|frequence)$/], ['amount', 'Montant (€)', /^(montant|cout|prix)/], ['note', 'Notes', /^(notes?|details?|commentaires?|remarques?|description)$/], ['ref', 'Référence YAK', /^(reference yak|identifiant yak|identifiant|id|ref yak)$/],
]
const LABEL = Object.fromEntries(CAL_COLS.map(([k, l]) => [k, l])) as Record<Key, string>
const CAL_STATES = ['À faire', 'En cours', 'Terminé', 'Annulé']
const CAL_REPEATS = ['Tous les jours', 'Toutes les semaines', 'Tous les mois', 'Tous les 3 mois', 'Tous les ans']
const REP = { daily: 0, weekly: 1, monthly: 2, quarterly: 3, yearly: 4 } as Record<string, number>
/** Colonnes utiles à chaque type, en plus de Type, Projet, Titre, Date et État */
const USES: Record<CalType, Key[]> = { tache: ['high', 'who', 'repeat', 'note'], rdv: ['at', 'dur', 'place', 'who', 'note'], echeance: ['repeat', 'amount'], post: ['note'], chantier: ['end', 'place', 'who', 'amount', 'note'], livraison: ['who', 'amount', 'note'], payer: ['who', 'amount'], encaisser: ['who', 'amount'] }
const COLL: Record<CalType, Coll> = { tache: 'tasks', rdv: 'items', echeance: 'deadlines', post: 'items', chantier: 'items', livraison: 'items', payer: 'money', encaisser: 'money' }
const ITEM: Partial<Record<CalType, Item['type']>> = { rdv: 'rdv', post: 'post', chantier: 'chantier', livraison: 'achat' }
export type CalRow = { type: CalType; id: string; projectId?: string; project: string; title: string; date: string; at?: string; dur?: number; end?: string; place?: string; who?: string; high?: boolean; state: string; repeat?: string; amount?: number; note?: string }

const typeOf = (c: Coll, x: any): CalType | undefined => c === 'tasks' ? 'tache' : c === 'deadlines' ? 'echeance' : c === 'money' ? x.open ? x.kind === 'income' ? 'encaisser' : 'payer' : undefined : (Object.keys(ITEM) as CalType[]).find(k => ITEM[k] === x.type)
const ITEM_STATE: Partial<Record<CalType, Record<string, number>>> = { rdv: { prevu: 0, fait: 2, annule: 3 }, post: { idee: 0, pret: 0, prepa: 1, publie: 2 }, chantier: { etude: 0, encours: 1, reception: 1, clos: 2 }, livraison: { commande: 0, route: 1, recu: 2, envoi: 2, clos: 2 } }
/** Une fiche de YAK vue comme une ligne du tableau */
function rowOf(t: CalType, x: any, d: Data): CalRow | undefined {
  const rep = x.repeat && x.repeat !== 'none' ? CAL_REPEATS[REP[x.repeat]] : undefined, b = { type: t, id: x.id, projectId: x.projectId, project: d.projects.find(p => p.id === x.projectId)?.name ?? '', title: x.title ?? x.label, state: CAL_STATES[ITEM[t] ? ITEM_STATE[t]![x.state] ?? 0 : x.done ? 2 : x.doing ? 1 : 0] }
  if (t === 'tache') return { ...b, date: x.due ?? '', high: x.high, who: x.who, repeat: rep, note: x.note }
  if (t === 'echeance') return { ...b, date: x.date, repeat: rep, amount: x.amount }
  if (t === 'rdv') return { ...b, date: x.start ?? '', at: x.at, dur: x.dur, place: x.place, who: x.client, note: x.note }
  if (t === 'post') return { ...b, date: x.start ?? '', note: x.note }
  if (t === 'chantier') return { ...b, date: x.start ?? x.end ?? '', end: x.start ? x.end : undefined, place: x.place, who: x.client, amount: x.amount, note: x.note }
  if (t === 'livraison') return { ...b, date: x.end ?? '', who: x.client, amount: x.amount, note: x.note }
  return { ...b, date: x.due ?? addDays(x.date, 30), who: x.who, amount: x.amount }
}
/** Tout ce qui est daté et pas terminé, dans l'ordre des dates */
export function calRows(d: Data, only?: string): CalRow[] {
  return (['tasks', 'deadlines', 'items', 'money'] as Coll[]).flatMap(c => (d[c] as any[]).flatMap(x => { const t = typeOf(c, x); if (!t || only && x.projectId !== only) return []; const r = rowOf(t, x, d); return r && r.date && !['Terminé', 'Annulé'].includes(r.state) ? [r] : [] })).sort((a, b) => a.date.localeCompare(b.date) || (a.at ?? '').localeCompare(b.at ?? '') || a.title.localeCompare(b.title))
}
/** Mêmes colonnes que CAL_COLS ; { d } est une date, { t } une heure */
export type Cell = string | number | undefined | { d: string } | { t: string }
export const calCells = (l: CalRow[]): Cell[][] => l.map(r => [CAL_TYPES[r.type], r.project, r.title, { d: r.date }, r.at ? { t: r.at } : undefined, r.dur, r.end ? { d: r.end } : undefined, r.place, r.who, r.high ? 'Haute' : '', r.state, r.repeat, r.amount === undefined ? undefined : r.amount / 100, r.note, r.id])
const fr = (s?: string) => (s ?? '').split('-').reverse().join('/'), safe = (s: string) => { const t = /^[=+@\t\r]/.test(s) ? "'" + s : s; return /[";\n\r]/.test(t) ? `"${t.replaceAll('"', '""')}"` : t }
/** CSV pour Excel en français : point-virgule, virgule décimale, dates jour/mois/année */
export const toCsv = (cols: string[], rows: Cell[][]) => '\ufeff' + [cols, ...rows.map(r => r.map(c => c === undefined ? '' : typeof c === 'number' ? String(c).replace('.', ',') : typeof c === 'string' ? c : 'd' in c ? fr(c.d) : c.t))].map(r => r.map(safe).join(';')).join('\r\n') + '\r\n'
export const calCsv = (l: CalRow[]) => toCsv(CAL_COLS.map(c => c[1]), calCells(l))

/** Titre de colonne ou nom, sans accent ni signe */
export const cellKey = (s: string) => fold(s ?? '').replace(/\(.*?\)|[_*:€]+/g, ' ').replace(/\s+/g, ' ').trim()
/** Ligne de titres et colonnes reconnues ; il faut au moins un titre et une date */
export function calHead(rows: string[][]): { head: number; map: Partial<Record<Key, number>> } | null {
  for (let head = 0; head < Math.min(15, rows.length); head++) {
    const h = rows[head].map(cellKey), map: Partial<Record<Key, number>> = {}, used = new Set<number>()
    for (const exact of [true, false]) for (const [k, l, re] of CAL_COLS) { if (k in map) continue; const i = h.findIndex((x, i) => x && !used.has(i) && (exact ? x === cellKey(l) : re.test(x))); if (i >= 0) { map[k] = i; used.add(i) } }
    if (map.title !== undefined && map.date !== undefined && (map.type !== undefined || Object.keys(map).length > 2)) return { head, map }
  }
  return null
}
const MONTHS = ['janv', 'fevr', 'mars', 'avr', 'mai', 'juin', 'juil', 'aout', 'sept', 'oct', 'nov', 'dec']
export const dateOf = (s: string) => { const x = toDate(s); if (x) return x; const m = fold(s).match(/(\d{1,2})(?:er)?\s+([a-z]{3,})\.?\s+(\d{4})/); const i = m ? MONTHS.findIndex(k => m[2].startsWith(k)) : -1; return m && i >= 0 ? toDate(`${m[1]}/${i + 1}/${m[3]}`) : undefined }
/** « 9h30 », « 09:30:00 », « 9 h » ou la fraction de jour d'Excel */
export const timeOf = (s: string) => {
  const t = s.trim().toLowerCase().replace(/^\d{4}-\d\d-\d\d\s+/, ''), m = t.match(/^(\d{1,2})\s*(?:h|:|$)\s*(\d{2})?(?:min)?(?::\d{2})?$/); let h: number, n: number
  if (m) [h, n] = [+m[1], +(m[2] ?? 0)]; else if (/^0?[.,]\d+$/.test(t)) { const x = Math.round(+t.replace(',', '.') * 1440); [h, n] = [Math.floor(x / 60), x % 60] } else return
  return h < 24 && n < 60 ? `${String(h).padStart(2, '0')}:${String(n).padStart(2, '0')}` : undefined
}
const minutes = (s: string) => { const t = s.trim().toLowerCase(), m = t.match(/^(\d{1,2})\s*(?:h|:)\s*(\d{1,2})?/), v = m ? +m[1] * 60 + +(m[2] ?? 0) : +(t.match(/^(\d+)(?:[.,]0+)?\s*(?:min|minutes|m)?$/)?.[1] ?? NaN); return v > 0 && v <= 1440 ? v : undefined }
const typeFrom = (s: string): CalType | undefined => { const f = cellKey(s); if (!f) return; const hit = (Object.keys(CAL_TYPES) as CalType[]).find(k => cellKey(CAL_TYPES[k]) === f); return hit ?? (/^(rdv|rendez|reunion|visite|appel|visio)/.test(f) ? 'rdv' : /^(tache|todo|action|a faire)/.test(f) ? 'tache' : /^(echeance|date limite|jalon|rappel)/.test(f) ? 'echeance' : /^(publi|post)/.test(f) ? 'post' : /^(chantier|travaux)/.test(f) ? 'chantier' : /^(livraison|reception|commande)/.test(f) ? 'livraison' : /encaiss|facture client/.test(f) ? 'encaisser' : /payer|paiement|facture/.test(f) ? 'payer' : undefined) }
const stateFrom = (s: string) => { const f = cellKey(s); return /^(annule|supprime)/.test(f) ? 3 : /^(termine|fait|fini|passe|publie|clos|ok|done|recu|oui|x$)/.test(f) ? 2 : /^(en cours|en preparation|en transit|commence)/.test(f) ? 1 : /^(a faire|prevu|a venir|non|pret|planifie|a l.etude|commande)/.test(f) ? 0 : undefined }
const repFrom = (s: string) => { const f = cellKey(s); const i = CAL_REPEATS.findIndex(r => cellKey(r) === f); return i >= 0 ? i : /^(jour|quotidien|chaque jour)/.test(f) ? 0 : /semaine|hebdo/.test(f) ? 1 : /3 mois|trimestr/.test(f) ? 3 : /mois|mensuel/.test(f) ? 2 : /\ban\b|annee|annuel/.test(f) ? 4 : undefined }

export type SheetChange = { row: number; /** étiquette affichée : type ou montant */ tag: string; coll: Coll; id?: string; title: string; date: string; projectId?: string; part: Record<string, any>; /** ce qui change, en clair */ diff: string[]; fresh: boolean; skip?: string; bad?: boolean; /** à cocher soi-même */ dup?: boolean; warn?: string }
export type CalChange = SheetChange & { type: CalType }
export type SheetPlan<T = SheetChange> = { list: T[]; /** noms de projet absents de YAK, avec leur nombre de lignes */ unknown: [string, number][]; samples: number }
export type CalPlan = SheetPlan<CalChange>
/** alias relie un nom de projet du fichier à un projet de YAK ('' : sans projet) ; can dit si on peut écrire dans ce dossier */
export type SheetOpts = { /** Revenu ou dépense quand le tableau ne le dit pas */ sens?: 'income' | 'expense'; only?: string; base?: CalType; alias?: Record<string, string>; can?(c: Coll, x: { projectId?: string; type?: string }): boolean }
export type CalOpts = SheetOpts
const STATE0: Partial<Record<CalType, string[]>> = { rdv: ['prevu', 'prevu', 'fait', 'annule'], post: ['pret', 'prepa', 'publie'], chantier: ['etude', 'encours', 'clos'], livraison: ['commande', 'route', 'recu'] }
const show = (k: Key, v: unknown): string => v === undefined || v === '' || v === false ? 'vide' : k === 'date' || k === 'end' ? fr(v as string) : k === 'amount' ? `${((v as number) / 100).toLocaleString('fr-FR')} €` : k === 'high' ? 'haute' : k === 'dur' ? `${v} min` : String(v).slice(0, 40)

/** Compare le tableau au calendrier. Une case vide ne change rien, un tiret vide la valeur, une ligne absente reste dans YAK. */
export function calPlan(rows: string[][], g: NonNullable<ReturnType<typeof calHead>>, d: Data, now: string, o: CalOpts = {}): CalPlan {
  const names = new Map(d.projects.map(p => [cellKey(p.name), p])), unknown = new Map<string, number>(), used = new Set<string>(), seen = new Set<string>(); let samples = 0
  const all = (['tasks', 'deadlines', 'items', 'money'] as Coll[]).flatMap(c => (d[c] as any[]).flatMap(x => { const t = typeOf(c, x); return t ? [{ c, x, t }] : [] })), byId = new Map(all.map(a => [a.x.id as string, a])), byName = new Map<string, typeof all>(); for (const a of all) { const k = `${a.t}|${a.x.projectId ?? ''}|${fold(a.x.title ?? a.x.label ?? '')}`; byName.set(k, [...(byName.get(k) ?? []), a]) }
  const cell = (r: string[], k: Key) => g.map[k] === undefined ? '' : (r[g.map[k]!] ?? '').trim().replace(/^'(?=[=+@])/, '')
  // Les lignes reliées par leur référence passent avant : une ligne sans référence ne doit pas prendre leur fiche
  const refs = new Set(rows.slice(g.head + 1).map(r => cell(r, 'ref')).filter(r => byId.has(r)))
  const list = rows.slice(g.head + 1).flatMap((r, i): CalChange[] => {
    const title = cell(r, 'title').slice(0, 300); if (!r.some(x => x?.trim())) return []
    if (/^exemple\s*:/i.test(title)) { samples++; return [] }
    const at = { row: g.head + i + 2, title: title || 'Sans titre', date: '', part: {}, diff: [], fresh: true } , bad = (skip: string, t: CalType = o.base ?? 'tache'): CalChange[] => [{ ...at, type: t, tag: CAL_TYPES[t], coll: COLL[t], skip, bad: true }], ref = cell(r, 'ref'), hit = ref ? byId.get(ref) : undefined
    const rawType = cell(r, 'type'), type = typeFrom(rawType) ?? (rawType ? undefined : hit?.t ?? (cell(r, 'at') ? 'rdv' : o.base ?? 'tache')); if (!type) return bad(`type inconnu : ${rawType.slice(0, 30)}`)
    const coll = COLL[type]; if (!title && !hit) return bad('titre manquant', type)
    if (hit && hit.t !== type) return bad(`cette fiche est de type ${CAL_TYPES[hit.t].toLowerCase()}, le type ne se change pas`, type)
    if (hit && used.has(ref)) return bad('référence déjà utilisée plus haut dans le fichier', type)
    const name = cell(r, 'project'), none = /^([-–—]|sans projet|aucun)$/i.test(name); let projectId = hit?.x.projectId as string | undefined
    if (none) projectId = undefined; else if (name) { const p = names.get(cellKey(name)), a = o.alias?.[name]; if (p) projectId = p.id; else if (a !== undefined) projectId = a || undefined; else { unknown.set(name, (unknown.get(name) ?? 0) + 1); return bad(`projet inconnu : ${name.slice(0, 40)}`, type) } } else if (!hit) projectId = o.only
    if (o.only && projectId !== o.only) return [{ ...at, type, tag: CAL_TYPES[type], coll, projectId, skip: 'autre projet' }]
    const rawDate = cell(r, 'date'), date = dateOf(rawDate); if (!date && (rawDate || !hit)) return bad(rawDate ? `date illisible : ${rawDate.slice(0, 20)}` : 'date manquante', type)
    const y = +(date ?? now).slice(0, 4); if (y < 2000 || y > 2100) return bad(`année à vérifier : ${y}`, type)
    const warn: string[] = [], v: Partial<Record<Key, any>> = {}
    for (const k of ['at', 'dur', 'end', 'place', 'who', 'high', 'repeat', 'amount', 'note'] as Key[]) {
      const raw = cell(r, k); if (!raw) continue
      if (!USES[type].includes(k)) { if (!/^([-–—]|normale|0)$/i.test(raw)) warn.push(`${LABEL[k].replace(/ \(.*/, '').toLowerCase()} non utilisé pour ce type`); continue }
      if (/^[-–—]$/.test(raw)) { if (k !== 'amount' || type !== 'payer' && type !== 'encaisser') v[k] = undefined; continue }
      const x = k === 'at' ? timeOf(raw) : k === 'dur' ? minutes(raw) : k === 'end' ? dateOf(raw) : k === 'high' ? /^(haute|urgente?|elevee?|oui|x|1)$/.test(cellKey(raw)) : k === 'amount' ? (n => n === undefined ? undefined : Math.abs(Math.round(n * 100)))(num(raw)) : k === 'repeat' ? /^(aucune|une seule fois|jamais|non)$/.test(cellKey(raw)) ? '' : (n => n === undefined ? undefined : CAL_REPEATS[n])(repFrom(raw)) : raw.slice(0, k === 'note' ? 8000 : 300)
      if (x === undefined) warn.push(`${LABEL[k].replace(/ \(.*/, '').toLowerCase()} illisible : ${raw.slice(0, 20)}`); else v[k] = x
    }
    if (v.repeat && !(type === 'tache' ? [0, 1, 2] : [2, 3, 4]).includes(CAL_REPEATS.indexOf(v.repeat))) { warn.push(`« ${v.repeat} » n’existe pas pour ${type === 'tache' ? 'une tâche' : 'une échéance'}`); delete v.repeat }
    if (v.end && date && v.end < date) { warn.push('date de fin avant le début, ignorée'); delete v.end }
    const rawState = cell(r, 'state'); let state = rawState ? stateFrom(rawState) : undefined; if (rawState && state === undefined) warn.push(`état inconnu : ${rawState.slice(0, 20)}`)
    if (state === 3 && type !== 'rdv') { warn.push('« Annulé » sert aux rendez-vous. Supprime cette ligne dans YAK'); state = undefined }
    if (state && coll === 'money') { warn.push('le paiement se note dans la page Argent'); state = undefined }
    if (ref && !hit) warn.push('référence inconnue, supprimée de YAK ?')
    const twins = hit ? [] : (byName.get(`${type}|${projectId ?? ''}|${fold(title)}`) ?? []).filter(a => !used.has(a.x.id) && !refs.has(a.x.id)), found = hit ?? twins.find(a => { const w = rowOf(type, a.x, d)!; return w.date === date && (type !== 'rdv' || !v.at || !w.at || v.at === w.at) }), old = found?.x, was = found && rowOf(type, old, d)!
    if (!found && twins.length) warn.push(`même titre déjà prévu le ${fr(rowOf(type, twins[0].x, d)!.date) || '?'}`)
    if (found) used.add(old.id)
    const day = date ?? was!.date, mark = `${type}|${projectId ?? ''}|${fold(title)}|${day}|${v.at ?? ''}`, dup = !found && (seen.has(mark) || !!ref); seen.add(mark)
    // Écrit les champs de la fiche ; diff garde ce qui a vraiment changé
    const part: Record<string, any> = {}, diff: string[] = [], same = (a: unknown, b: unknown) => (a || undefined) === (b || undefined), set = (k: Key, f: string, val: any, shown = val) => { if (was && same((was as any)[k], shown)) return; if (!was && (val === undefined || val === '')) return; part[f] = val === '' ? undefined : val; if (was) diff.push(`${LABEL[k].replace(/ \(.*/, '')} : ${show(k, (was as any)[k])} → ${show(k, shown)}`) }
    if (title && (!was || was.title !== title)) { part[coll === 'money' ? 'label' : 'title'] = title; if (was) diff.push(`Titre : ${was.title.slice(0, 40)} → ${title.slice(0, 40)}`) }
    if ((old?.projectId ?? undefined) !== projectId) { part.projectId = projectId; if (was) diff.push(`Projet : ${was.project || 'sans projet'} → ${d.projects.find(p => p.id === projectId)?.name ?? 'sans projet'}`) }
    if (type === 'chantier') { const span = 'end' in v ? !!v.end : !!was?.end; if (span) { set('date', 'start', day); if ('end' in v) set('end', 'end', v.end) } else { if (!was || was.date !== day || 'end' in v && was.end) { set('date', old?.start && !old?.end ? 'start' : 'end', day); if (was?.end && 'end' in v) { part.start = undefined; part.end = day; diff.push('Date de fin : vide') } } } }
    else { const f = type === 'tache' ? 'due' : type === 'echeance' ? 'date' : type === 'livraison' ? 'end' : coll === 'money' ? 'due' : 'start'; set('date', f, day); if (f in part && (type === 'echeance' || type === 'tache' && (v.repeat || !('repeat' in v) && was?.repeat))) part.anchor = day }
    for (const k of ['at', 'dur', 'place', 'high', 'amount', 'note'] as Key[]) if (k in v) set(k, k, v[k] || undefined)
    if ('who' in v) { set('who', type === 'tache' || coll === 'money' ? 'who' : 'client', v.who); if (type === 'tache' && 'who' in part && old?.whoId) part.whoId = undefined }
    if ('repeat' in v) { set('repeat', 'repeat', v.repeat ? Object.keys(REP).find(k => REP[k] === CAL_REPEATS.indexOf(v.repeat)) : 'none', v.repeat); if (part.repeat && part.repeat !== 'none') part.anchor = day }
    if (state !== undefined && (!was || CAL_STATES.indexOf(was.state) !== state)) {
      const rep = part.repeat ?? old?.repeat, loops = rep && rep !== 'none', say = () => { if (was) diff.push(`État : ${was.state} → ${CAL_STATES[state!]}`) }
      if (STATE0[type]) { const s = STATE0[type]![state]; if (was || state) { part.state = s; say() } }
      else if (state === 2 && loops) { // une répétition terminée passe à la date suivante
        const next = type === 'tache' ? nextTask({ ...old, ...part, due: day } as Task, now) : nextDate(day, rep, part.anchor ?? old?.anchor); part[type === 'tache' ? 'due' : 'date'] = next; part.anchor ??= old?.anchor ?? day; if (was) diff.push(`Fait, prochaine fois le ${fr(next)}`)
      } else if (type === 'tache') { if (state === 2) { part.done = true; part.doneAt = `${now}T12:00:00.000Z` } else { if (old?.done) { part.done = false; part.doneAt = undefined } part.doing = state === 1 || undefined } say() }
      else if (type === 'echeance') { if (state !== 1) { part.done = state === 2; say() } }
    }
    if (coll === 'money' && !found && part.amount === undefined) return bad('montant manquant', type)
    if (old) { for (const k of Object.keys(part)) if (JSON.stringify(old[k] ?? null) === JSON.stringify(part[k] ?? null)) delete part[k]; if (!Object.keys(part).length) diff.length = 0; else if (!diff.length) for (const k of Object.keys(part)) delete part[k] }
    const target = { ...old, ...part, type: ITEM[type] ?? old?.type }, no = o.can && Object.keys(part).length && (!o.can(coll, target) || old && !o.can(coll, old)) ? 'dossier en lecture seule' : undefined
    return [{ row: at.row, title: title || was!.title, date: day, type, tag: CAL_TYPES[type], coll, id: old?.id, projectId, part, diff, fresh: !found, ...(dup && { dup }), ...(warn.length && { warn: warn.join(', ') }), ...(no && { bad: true }), skip: no ?? (found && !diff.length ? 'déjà à jour' : undefined) }]
  })
  return { list, unknown: [...unknown], samples }
}
/** Fiche complète pour une ligne nouvelle */
export function calNew(c: CalChange, id: string, at: string) {
  const base: Record<CalType, object> = { tache: { done: false }, rdv: { type: 'rdv', state: 'prevu' }, echeance: { done: false, repeat: 'none', category: 'Administratif', anchor: c.date }, post: { type: 'post', state: 'pret' }, chantier: { type: 'chantier', state: 'encours' }, livraison: { type: 'achat', state: 'commande' }, payer: { kind: 'expense', repeat: 'none', open: true, date: at.slice(0, 10) }, encaisser: { kind: 'income', repeat: 'none', open: true, date: at.slice(0, 10) } }
  return Object.fromEntries(Object.entries({ ...base[c.type], ...c.part, id, createdAt: at }).filter(([, v]) => v !== undefined)) as unknown as { id: string } & Partial<Money>
}
