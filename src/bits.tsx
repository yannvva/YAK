// Petites fonctions partagées par plusieurs pages. Rangées à part pour ne pas charger une page entière avec elles.
import { launch, procBy } from './lib/enchaine'
import { useState } from 'react'
import { Brain, CalendarClock, CalendarPlus, Check, CircleAlert, CircleCheck, CircleDashed, CircleX, ListPlus, Mail, Megaphone, NotebookPen, Plus, RefreshCw, UserPlus, Banknote, FolderPlus, Package, ReceiptText, Trash2, FileDown, Building2, ClipboardList, ListTree, X } from 'lucide-react'
import { newId, useApp } from './ctx'
import { day, when, IconBtn } from './ui'
import { ghOf, salesOf } from './lib/relie'
import type { DocOpts } from './lib/makefile'
import { alike, findProject, memoryKind } from './lib/context'
import { addDays, addMonths, monthRange, parseAmount, safeUrl, today } from './lib/logic'
import { bookPlan, byProduct, PAY_ID, readPays } from './lib/ventes'
import { fieldsOf, findTargets, parseSet, planUpdate } from './lib/change'
import { timeOf } from './lib/calfile'
import { fold, quickTask } from './lib/quick'
import { cash, readSales } from './lib/stripe'
import { unseal } from './lib/vault'
import { COLORS, KINDS, STATES, TASK_REPEAT, type ItemType, type Act, type Coll, type Data, type Kind, type Money, type Project, type RepoState, type Sales, type Task } from './types'

let wiping = 0
export function useCopy() {
  const { toast } = useApp()
  return async (text: string, what: string, wipe?: boolean) => {
    // Au bout de 30 secondes, on n'efface que notre secret : si tu as copié autre chose entre-temps, on n'y touche pas
    const clean = async () => { try { if (await navigator.clipboard.readText() === text) { await navigator.clipboard.writeText(''); toast('Presse-papiers vidé') } } catch { toast('Pense à vider le presse-papiers : ton secret y est peut-être encore') } }
    try { await navigator.clipboard.writeText(text); toast(`${what} : copié`); clearTimeout(wiping); if (wipe) wiping = window.setTimeout(() => { if (document.hasFocus()) clean(); else addEventListener('focus', clean, { once: true }) }, 30_000) } catch { toast('Copie bloquée par le navigateur', true) }
  }
}
const RUN: Record<string, [string, string]> = { success: ['Tests réussis', 'good'], failure: ['Tests en échec', 'bad'], timed_out: ['Tests trop longs', 'bad'], startup_failure: ['Tests en échec', 'bad'], cancelled: ['Tests annulés', ''], skipped: ['Tests ignorés', ''], action_required: ['Action demandée', 'warn'] }
export function RunPill({ run }: { run: RepoState['run'] }) {
  if (!run) return <span className="pill">Pas de tests</span>
  const [l, k] = run.status !== 'completed' ? ['Tests en cours', 'warn'] : RUN[run.result ?? ''] ?? ['Tests terminés', '']
  const I = k === 'good' ? CircleCheck : k === 'bad' ? CircleX : k === 'warn' ? CircleAlert : CircleDashed
  return <span className={'pill ' + k}><I size={15} aria-hidden />{l}</span>
}
export { ghOf, salesOf }
export const keyId = (p: Project) => 'cx-stripe-' + p.id
export function useStripe() {
  const { data, vault, store, demo, toast, save } = useApp(), [busy, setBusy] = useState<Record<string, boolean>>({})
  async function sync(p: Project, quiet?: boolean) {
    const s = data.secrets.find(x => x.id === keyId(p))
    if (demo) { if (!quiet) toast('Les ventes réelles s’affichent dans ta version installée'); return }
    if (!s || !vault) return
    setBusy(b => ({ ...b, [p.id]: true }))
    const base = { id: 'st-' + p.id, projectId: p.id, at: new Date().toISOString() }
    try {
      const sales = await readSales((await unseal(vault, s)).password, fetch, Date.now(), p.stripeBook ? lastBooked(data.money, p) : '')
      await store.save('sync', { ...base, sales })
      if (p.stripeBook) p.stripeBy === 'produit' ? await bookProducts(p, (await unseal(vault, s)).password, data.money, store) : book(p, sales, save)
    } catch (e) { if (!quiet) toast((e as Error).message, true); const old = salesOf(data.sync, p); if (navigator.onLine) store.save('sync', { ...base, at: old?.sales ? old.at : base.at, sales: old?.sales, error: (e as Error).message }).catch(() => {}) } finally { setBusy(b => ({ ...b, [p.id]: false })) }
  }
  return { busy, sync, locked: !vault, has: (p: Project) => demo ? !!salesOf(data.sync, p) : data.secrets.some(x => x.id === keyId(p)) }
}
export function DayBars({ days, from, currency }: { days: number[]; from: string; currency: string }) {
  const [at, setAt] = useState<number | null>(null), top = Math.max(1, ...days), sum = days.reduce((a, b) => a + b, 0)
  return <div className="daybars"><div className="wbars" onPointerLeave={() => setAt(null)} role="img" aria-label={`Ventes des ${days.length} derniers jours : ${cash(sum, currency)} au total, ${cash(top, currency)} le meilleur jour`}>{days.map((v, i) => <span key={i} onPointerEnter={() => setAt(i)}><i style={{ height: `${Math.max(0, v) / top * 100}%` }} /></span>)}</div><p className="ends">{at === null ? <><span>{day(from)}</span><span>aujourd’hui</span></> : <span>{day(addDays(from, at))} : {cash(days[at], currency)}</span>}</p></div>
}
export const ACT = { procedure: [ListTree, 'Procédure'], update: [RefreshCw, 'Modification'], rdv: [CalendarClock, 'Rendez-vous'], contact: [UserPlus, 'Contact'], task: [ListPlus, 'Tâche'], post: [Megaphone, 'Publication'], deadline: [CalendarPlus, 'Échéance'], note: [NotebookPen, 'Note'], memory: [Brain, 'À retenir'], mail: [Mail, 'Mail prêt'], money: [Banknote, 'Argent'], project: [FolderPlus, 'Nouveau projet'], product: [Package, 'Produit'], quote: [ReceiptText, 'Brouillon de devis'], delete: [Trash2, 'Suppression'], export: [FileDown, 'Fichier'], company: [Building2, 'Société'], item: [ClipboardList, 'Fiche'] } as const
export type Undo = [Coll, string, object | undefined]
/** Mots qui désignent chaque type de fiche */
const ITEM_WORDS: Partial<Record<ItemType, RegExp>> = { bug: /bug|erreur/, fonction: /fonction|amelioration|feuille|idee/, chantier: /chantier/, materiel: /materiel|outil/, service: /service/, reseau: /reseau|compte social/, commande: /commande|script/, env: /environnement|serveur/, base: /base/, offre: /offre|amazon/ }
/** Exécute une action proposée, une fois validée par toi ; renvoie false si elle ne peut pas l'être */
export function useRunAct() {
  const { data, apply, remove, toast: toast0, go, setDraft } = useApp()
  return (a: Act, here?: string, o: { /** garde de quoi annuler */ log?: Undo[]; quiet?: boolean; /** agent qui écrit, et la demande d'origine */ by?: string; why?: string } = {}): boolean => {
    const note = (c: Coll, id: string) => o.log?.push([c, id, (data[c] as unknown as { id: string }[]).find(x => x.id === id)]), toast = (m: string, bad?: boolean) => { if (!o.quiet || bad) toast0(m, bad) }
    const save = ((c: Coll, item: { id: string }, msg?: string) => { note(c, item.id); apply([{ c, item } as never], o.quiet ? undefined : msg, { by: o.by, why: o.why, say: msg }) }) as ReturnType<typeof useApp>['save'], patch = ((c: Coll, id: string, part: object, msg?: string) => { note(c, id); apply([{ c, id, part } as never], o.quiet ? undefined : msg, { by: o.by, why: o.why, say: msg }) }) as ReturnType<typeof useApp>['patch']
    const named = a.project && a.project !== 'sans projet', pid = (named && findProject(a.project!, data.projects)) || here, base = { id: newId(), createdAt: new Date().toISOString(), projectId: pid }
    if (named && !pid) toast(`Projet « ${a.project} » non reconnu : à classer ensuite`, true)
    // La fiche existe déjà : on complète ses cases, on n'en crée pas une deuxième
    const enrich = (coll: Coll, id: string, title: string, extra: Record<string, unknown> = {}): boolean => { const t = { coll, id, title, kind: '' }, { part, odd } = fieldsOf(t, a.set, data), was = (data[coll] as unknown as Record<string, unknown>[]).find(x => x.id === id)!, full = { ...extra, ...part }, diff = Object.fromEntries(Object.entries(full).filter(([k, v]) => v !== undefined && v !== '' && was[k] !== v)), miss = odd.filter(([k]) => !/^(mode|type|format)$/.test(k)); if (miss.length) toast(`Sans case prévue : ${miss.map(x => x[0]).join(', ')}`, true); if (!Object.keys(diff).length) { toast(`${title} : déjà à jour`); return true } patch(coll, id, diff as never, `${title} : ${Object.keys(diff).length} case${Object.keys(diff).length > 1 ? 's' : ''} remplie${Object.keys(diff).length > 1 ? 's' : ''}`); return true }
    const stamp = new Date().toLocaleDateString('fr-FR'), join = (old: string | undefined, add: string) => !old?.trim() ? add : fold(old).includes(fold(add.trim())) ? old : `${old.trimEnd()}\n\nAjout du ${stamp}\n${add}`, over = /mode\s*=\s*rempla/i.test(a.set ?? '')
    if (a.type === 'company') { const old = data.companies.find(c => fold(c.name) === fold(a.title) || !!c.siren && c.siren === fieldsOf({ coll: 'companies', id: '', title: '', kind: '' }, a.set, data).part.siren); if (old) return enrich('companies', old.id, old.name, a.detail ? { note: over ? a.detail : join(old.note, a.detail) } : {}); const { part } = fieldsOf({ coll: 'companies', id: base.id, title: a.title, kind: '' }, a.set, data); save('companies', { ...part, id: base.id, name: a.title, createdAt: base.createdAt, ...(a.detail && { note: a.detail }) } as never, 'Société ajoutée'); if (pid && !data.projects.find(p => p.id === pid)?.companyId) patch('projects', pid, { companyId: base.id }); return true }
    if (a.type === 'item') { const kind = fold(parseSet(a.set).find(x => x[0] === 'type')?.[1] ?? ''), type = (Object.entries(ITEM_WORDS).find(([, re]) => re!.test(kind))?.[0] ?? '') as ItemType; if (!type) { toast(`Type de fiche non reconnu pour « ${a.title} »`, true); return false } const old = data.items.find(i => i.type === type && i.projectId === pid && fold(i.title) === fold(a.title)); if (old) return enrich('items', old.id, old.title, a.detail ? { note: over ? a.detail : join(old.note, a.detail) } : {}); const { part } = fieldsOf({ coll: 'items', id: base.id, title: a.title, kind: '' }, (a.set ?? '').replace(/(^|;)\s*type\s*[=:][^;]*/i, ''), data); save('items', { state: Object.keys(STATES[type])[0], ...part, ...base, type, title: a.title, note: a.detail || undefined, ...(a.date && { start: a.date }) } as never, 'Fiche ajoutée'); return true }
    if (a.type === 'note') { const old = data.notes.find(n => n.projectId === pid && n.title && fold(n.title) === fold(a.title)); if (old) { const body2 = over ? a.detail : join(old.body, a.detail); if (body2 === old.body) { toast('Cette note le dit déjà'); return true } patch('notes', old.id, { body: body2, updatedAt: new Date().toISOString() }, 'Note complétée'); return true } }
    if (a.type === 'update') {
      const l = findTargets(data, a.title, pid); if (l.length !== 1) { toast(l.length ? `Plusieurs fiches ressemblent à « ${a.title} » : précise laquelle` : `Je ne trouve pas « ${a.title} »`, true); return false }
      if (a.detail && l[0].coll === 'notes') { const n = data.notes.find(x => x.id === l[0].id)!; patch('notes', n.id, { body: over ? a.detail : join(n.body, a.detail), updatedAt: new Date().toISOString() }, 'Note mise à jour'); if (!parseSet(a.set).some(x => x[0] !== 'mode')) return true }
      const c = planUpdate(a, data, today(), l[0]); if (c.skip) { toast(c.skip === 'déjà à jour' ? 'C’est déjà le cas' : c.skip, c.skip !== 'déjà à jour'); return c.skip === 'déjà à jour' }
      patch(c.coll, c.id!, c.part as never, 'Fiche mise à jour'); return true
    }
    if (a.type === 'rdv' || a.type === 'contact') {
      const s = parseSet(a.set), get = (re: RegExp) => s.find(x => re.test(x[0]))?.[1]
      if (a.type === 'contact') { const email = get(/mail/), old = data.contacts.find(c => email && c.email?.toLowerCase() === email.toLowerCase() || fold(c.name) === fold(a.title)); if (old) return enrich('contacts', old.id, old.name, a.detail ? { note: over ? a.detail : join(old.note, a.detail) } : {}); save('contacts', { ...base, name: a.title, email, phone: get(/tel/), role: get(/role|metier|fonction/), org: get(/entreprise|societe/), note: a.detail || undefined }, 'Contact ajouté'); return true }
      const h = timeOf(get(/heure/) ?? ''), start = a.date || (h && h < new Date().toTimeString().slice(0, 5) ? addDays(today(), 1) : today())
      if (data.items.some(i => i.type === 'rdv' && i.state !== 'annule' && i.start === start && (i.at ?? '') === (h ?? '') && fold(i.title) === fold(a.title))) { toast('Ce rendez-vous est déjà dans ton calendrier'); return true }
      const lasts = minutes(get(/duree/) ?? ''); save('items', { ...base, type: 'rdv', state: 'prevu', title: a.title, start, at: h, ...(lasts && { dur: lasts }), place: get(/lieu|adresse/), client: get(/avec|client|qui/), note: a.detail || undefined }, 'Rendez-vous ajouté'); return true
    }
    if (['money', 'project', 'product', 'quote', 'delete', 'export'].includes(a.type)) {
      const l = parseSet(a.set), get = (re: RegExp) => l.find(x => re.test(x[0]))?.[1], cents = (v?: string) => { const n = v ? parseAmount(v.replace(/€|euros?/gi, '').trim()) : undefined; return n ?? undefined }
      if (a.type === 'money') { const amount = cents(get(/montant|prix/)); if (!amount) { toast(`Montant manquant pour « ${a.title} »`, true); return false } const income = /revenu|recette|encaiss|entree|vente/.test(fold(get(/sens|type/) ?? 'dépense')), open = /oui|vrai|a (payer|encaisser)/.test(fold(get(/payer|encaisser|ouvert/) ?? '')); if (data.money.some(m => m.amount === Math.abs(amount) && m.date === (a.date || today()) && m.kind === (income ? 'income' : 'expense') && fold(m.label) === fold(a.title) && m.projectId === pid)) { toast('Ce mouvement est déjà noté'); return true } save('money', { ...base, label: a.title, kind: income ? 'income' : 'expense', amount: Math.abs(amount), date: a.date || today(), repeat: 'none', who: get(/avec|client|fournisseur|qui/), cat: get(/categorie|poste/), ...(open && { open: true, due: get(/echeance/)?.match(/^\d{4}-\d{2}-\d{2}$/)?.[0] }) }, 'Mouvement ajouté'); return true }
      if (a.type === 'project') { const had = data.projects.find(p => fold(p.name) === fold(a.title)); if (had) return enrich('projects', had.id, had.name, a.detail && !had.description ? { description: a.detail } : {}); const more = fieldsOf({ coll: 'projects', id: base.id, title: a.title, kind: '' }, a.set, data).part; const k = fold(get(/type/) ?? ''), kind = (Object.keys(KINDS) as Kind[]).find(x => k.includes(x)) ?? (/batiment|travaux/.test(k) ? 'btp' : 'site'); save('projects', { ...more, id: base.id, createdAt: base.createdAt, name: a.title, description: a.detail || undefined, kind, status: 'encours', url: safeUrl(get(/site|adresse|url/)), color: COLORS[data.projects.length % COLORS.length], links: [] }, 'Projet créé'); setTimeout(() => dispatchEvent(new CustomEvent('yak-creation', { detail: base.id })), 60); return true }
      if (a.type === 'product') { const n = Number(get(/stock/)), had = data.items.find(i => i.type === 'produit' && i.projectId === pid && fold(i.title) === fold(a.title)); if (had) return enrich('items', had.id, had.title); save('items', { ...base, type: 'produit', state: 'prepa', title: a.title, body: a.detail || undefined, price: cents(get(/prix/)), cost: cents(get(/cout/)), stock: Number.isInteger(n) && n >= 0 && get(/stock/) ? n : undefined }, 'Produit ajouté'); return true }
      if (a.type === 'quote') { const num = (v?: string) => Number((v ?? '').replace(/[€%\s\u00a0\u202f]/g, '').replace(',', '.')), lines = a.detail.split('\n').map(x => x.replace(/^\s*[-*|]\s*/, '').split('|').map(y => y.trim())).filter(x => x[0] && !/^(d[ée]signation|-+)$/i.test(x[0])).map(x => ({ t: x[0], q: num(x[1]) || 1, u: x[2] || 'u', p: Math.round((num(x[3]) || 0) * 100), v: x[4] && Number.isFinite(num(x[4])) ? num(x[4]) : 20 })), c = data.contacts.find(x => fold(x.name) === fold(get(/client/) ?? '') || fold(x.org ?? '') === fold(get(/client/) ?? '-')); save('items', { ...base, type: 'piece', pk: 'devis', state: 'brouillon', title: a.title, client: c?.org || c?.name || get(/client/), address: c?.address, siren: c?.siren, start: today(), lines } as never, 'Brouillon de devis créé'); return true }
      if (a.type === 'export') { makeExport(a, data, pid).then(ok => toast(ok ? 'Fichier téléchargé' : 'Le téléchargement marche dans ta version installée', !ok), e => toast((e as Error).message, true)); return true }
      const t = findTargets(data, a.title, pid); if (t.length !== 1) { toast(t.length ? `Plusieurs fiches ressemblent à « ${a.title} » : précise laquelle` : `Je ne trouve pas « ${a.title} »`, true); return false }
      if (t[0].coll === 'projects') { toast('Un projet se supprime depuis sa fiche, avec tout son contenu', true); return false }
      note(t[0].coll, t[0].id); remove([[t[0].coll, t[0].id]], 'Supprimé'); return true
    }
    if (a.type === 'procedure') { const p = procBy(a.title, data); if (!p) { toast(`Procédure inconnue : ${a.title}`, true); return false } const l = launch(p, { date: a.date || (p.category === 'fin' ? addDays(today(), 21) : today()), name: a.detail.split('\n')[0].slice(0, 80) || undefined, projectId: pid, now: today(), run: base.id, at: base.createdAt }); l.forEach(t => note('tasks', t.id)); apply(l.map(item => ({ c: 'tasks' as const, item })), o.quiet ? undefined : `${p.title} : ${l.length} tâches créées`, { by: o.by, why: o.why, say: `${p.title} : ${l.length} tâches créées` }); return true }
    if (a.type === 'deadline' && !a.date) { toast('Cette échéance n’a pas de date : demande-la à l’agent', true); return false }
    if (a.type === 'note' && !pid) { toast('Choisis un projet : cette note n’en cite aucun', true); return false }
    if (a.type === 'task' && data.tasks.some(t => !t.done && t.projectId === pid && fold(t.title).trim() === fold(a.title).trim())) { const t = data.tasks.find(t => !t.done && t.projectId === pid && fold(t.title).trim() === fold(a.title).trim())!; if (a.date && a.date !== t.due) patch('tasks', t.id, { due: a.date }, 'Cette tâche existait : sa date est mise à jour'); else toast('Cette tâche est déjà dans ta liste'); return true }
    if (a.type === 'deadline' && data.deadlines.some(x => !x.done && x.date === a.date && fold(x.title) === fold(a.title))) { toast('Cette échéance est déjà notée'); return true }
    if (a.type === 'task') save('tasks', { ...base, title: a.title, note: a.detail || undefined, due: a.date || undefined, done: false }, 'Tâche ajoutée')
    if (a.type === 'deadline') save('deadlines', { ...base, title: a.title, date: a.date!, anchor: a.date, category: 'Administratif', repeat: 'none', done: false }, 'Échéance ajoutée')
    if (a.type === 'note') save('notes', { ...base, title: a.title, body: a.detail ?? '', updatedAt: base.createdAt }, 'Note ajoutée')
    if (a.type === 'post') save('items', { ...base, type: 'post', state: a.date ? 'prepa' : 'idee', title: a.title, body: a.detail || undefined, start: a.date || undefined }, 'Publication ajoutée')
    if (a.type === 'memory') { const old = alike(a.title, data.memories.filter(m => m.projectId === pid)); save('memories', { ...old, id: old?.id ?? base.id, createdAt: old?.createdAt ?? base.createdAt, ...(old && { updatedAt: base.createdAt }), text: a.title, kind: memoryKind(a.title), projectId: pid, source: `Conversation du ${stamp}`, by: o.by ?? 'YAK' }, old ? 'Souvenir mis à jour' : 'Gardé en mémoire') }
    // L'adresse du destinataire est retrouvée ici, dans tes contacts : l'IA ne l'a jamais vue
    if (a.type === 'mail') { const to = a.to && data.contacts.find(c => c.email && (fold(c.name) === fold(a.to!) || fold(c.name).includes(fold(a.to!))))?.email; setDraft({ subject: a.title, text: a.detail, projectId: pid, to: to || undefined }); go('mail') }
    return true
  }
}
/** Remet les fiches comme avant */
export function useUndo() { const { data, store, toast } = useApp(); return async (l: Undo[]) => { try { for (const [c, id, was] of [...l].reverse()) if (was) await store.save(c, was as never); else if ((data[c] as { id: string }[]).some(x => x.id === id)) await store.remove([[c, id]]); toast('Annulé') } catch (e) { toast((e as Error).message, true) } } }
const minutes = (v: string) => { const m = fold(v).match(/(\d+)\s*(h|min|m)?\s*(\d{2})?/); return m ? m[2] === 'h' ? +m[1] * 60 + +(m[3] ?? 0) : +m[1] : 0 }
/** En-tête, destinataire et modèle du document ; la société vient du dossier, sinon de l'unique société connue */
function docOpts(set: [string, string][], data: Data, pid?: string): DocOpts {
  const get = (k: RegExp) => set.find(x => k.test(fold(x[0])))?.[1]?.trim() || undefined, p = data.projects.find(x => x.id === pid), c = data.companies.find(x => x.id === p?.companyId) ?? (data.companies.length === 1 ? data.companies[0] : undefined), m = fold(get(/^modele/) ?? ''), model: DocOpts['model'] = /courrier|lettre/.test(m) ? 'courrier' : /rapport|dossier|memoire/.test(m) ? 'rapport' : /contrat|convention/.test(m) ? 'contrat' : /compte/.test(m) ? 'compte-rendu' : 'note', plain = /non|sans/.test(fold(get(/^en-?tete/) ?? ''))
  return { model, foot: p?.name ?? 'YAK', sub: get(/^sous-?titre/), ref: get(/^ref/), place: get(/^lieu/) ?? (model === 'courrier' ? c?.address?.match(/\d{5}\s+([^,]+)$/)?.[1] : undefined), to: get(/^destinataire/)?.split(/\s*[/\n]\s*/).filter(Boolean).slice(0, 6), by: get(/^signataire|^auteur/) ?? (model === 'courrier' ? c?.manager : undefined), ...(c && !plain && { from: { name: c.name, lines: [c.address, [c.siren && `SIREN ${c.siren.replace(/(\d{3})(?=\d)/g, '$1 ')}`, c.tva && `TVA ${c.tva}`].filter(Boolean).join(', ')].filter((x): x is string => !!x) } }) }
}
/** Fichier demandé à un agent : chiffres pris dans YAK, ou texte qu'il a rédigé */
async function makeExport(a: Act, data: Data, pid?: string): Promise<boolean> {
  const [{ makeDocx, makeXlsx }, { fileName, SETS, tabOf, tabsIn }, { toCsv }] = await Promise.all([import('./lib/makefile'), import('./lib/exports'), import('./lib/calfile')]), l = parseSet(a.set), get = (k: RegExp) => fold(l.find(x => k.test(x[0]))?.[1] ?? ''), fmt = get(/format/), word = /word|docx|texte/.test(fmt), want = get(/contenu/).split(/[,+]| et /).map(x => x.trim()), sets = (Object.keys(SETS) as (keyof typeof SETS)[]).filter(k => want.some(w => w && (w === k || k.startsWith(w) || w.startsWith(k)))), name = fileName(a.title), own = sets.map(k => tabOf(k, data, pid))
  if (word) { const cell = (v: unknown) => v == null ? '' : typeof v === 'object' ? 'd' in v ? String((v as { d: string }).d).split('-').reverse().join('/') : `${(v as { eur: number }).eur.toLocaleString('fr-FR', { minimumFractionDigits: 2 })} €` : String(v).replace(/\|/g, '/').replace(/\n/g, ' '), body = [a.detail, ...own.map(t => { const keep = t.cols.map((_, i) => i).filter(i => t.rows.some(r => r[i] != null && r[i] !== '')).slice(0, 6); return `## ${t.name}\n\n| ${keep.map(i => t.cols[i]).join(' | ')} |\n|${keep.map(() => '---|').join('')}\n${t.rows.slice(0, 500).map(r => `| ${keep.map(i => cell(r[i])).join(' | ')} |`).join('\n')}` })].filter(Boolean).join('\n\n'); if (!body.trim()) throw new Error('Rien à écrire dans ce document'); return download(name + '.docx', makeDocx(a.title, body, docOpts(parseSet(a.set), data, pid)), 'application/vnd.openxmlformats-officedocument.wordprocessingml.document') }
  const tabs = [...own, ...tabsIn(a.detail, a.title)].filter(t => t.cols.length); if (!tabs.length || !tabs.some(t => t.rows.length)) throw new Error('Aucune ligne à exporter pour l’instant')
  if (/csv/.test(fmt)) return download(name + '.csv', toCsv(tabs[0].cols, tabs[0].rows.map(r => r.map(v => v && typeof v === 'object' && 'eur' in v ? v.eur : v ?? undefined)) as never)); return download(name + '.xlsx', makeXlsx(tabs, a.title), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
}
export function ActCard({ a, onRun, onUndo, onRefuse, onView }: { a: Act; /** aperçu du fichier, à côté */ onView?(): void; onRun(): void; onUndo?(): void; onRefuse?(): void }) {
  const [I, l] = ACT[a.type], { data } = useApp(), found = (a.type === 'update' || a.type === 'delete') && !a.done ? findTargets(data, a.title, findProject(a.project || 'sans projet', data.projects) || undefined) : [], plan = found.length === 1 && a.type === 'update' ? planUpdate(a, data, today(), found[0]) : null, note = a.type === 'delete' && !a.done ? found.length === 1 ? `${found[0].kind} à supprimer` : found.length ? 'Plusieurs fiches portent ce nom' : 'Fiche introuvable' : a.type !== 'update' ? a.set?.replaceAll('=', ' : ').replaceAll(';', ',') : a.done ? '' : plan ? plan.skip ?? plan.diff.join(', ') : found.length ? 'Plusieurs fiches portent ce nom' : 'Fiche introuvable'
  return <div className="act"><I size={18} aria-hidden /><span className="grow"><b>{a.title}</b><small>{[l, a.type === 'mail' && a.to && `pour ${a.to}`, a.project !== 'sans projet' && a.project, a.date && when(a.date)].filter(Boolean).join(', ')}</small>{a.failed && !a.done && <span className="adetail err">Pas réussi : complète la fiche à la main ou précise ta demande.</span>}{note && <span className="adetail">{note}</span>}{a.detail && !onView && <span className="adetail">{a.detail.length > 600 ? a.detail.slice(0, 600) + '…' : a.detail}</span>}</span>{a.refused ? <span className="pill">Refusé</span> : a.undone ? <span className="pill">Annulé</span> : a.done ? a.type === 'export' ? <span className="btns">{onView && <button className="btn ghost sm" onClick={onView}>Aperçu</button>}<button className="btn ghost sm" onClick={onRun}>Télécharger</button></span> : <span className="btns"><span className="pill good"><Check size={14} aria-hidden />Fait</span>{onUndo && <button className="link" onClick={onUndo}>Annuler</button>}</span> : <span className="btns">{onRefuse && <IconBtn icon={X} label={`Refuser : ${a.title}`} onClick={onRefuse} />}{a.type === 'export' && onView && <button className="btn ghost sm" onClick={onView}>Aperçu</button>}<button className="btn ghost sm" onClick={onRun}>{a.type === 'mail' ? 'Ouvrir' : a.type === 'memory' ? 'Retenir' : a.type === 'update' ? 'Mettre à jour' : a.type === 'delete' ? 'Supprimer' : a.type === 'export' ? 'Télécharger' : 'Ajouter'}</button></span>}</div>
}
/** Dernier mois déjà reporté : la lecture repart de là pour ne sauter aucun mois */
const lastBooked = (l: Money[], p: Project) => l.filter(m => m.id.startsWith(`stripe-${p.id}-`)).map(m => m.id.slice(-7)).sort().pop() ?? ''
/** Une ligne par mois dans Argent, réécrite à chaque lecture : jamais de doublon */
export function book(p: Project, s: Sales, save: ReturnType<typeof useApp>['save']) {
  if (s.currency !== 'eur' || s.partial || !s.live) return
  const cur = today().slice(0, 7)
  for (const m of Object.keys(s.months)) save('money', { id: `stripe-${p.id}-${m}`, label: 'Ventes Stripe', projectId: p.id, kind: 'income', amount: Math.max(0, s.months[m]), date: m === cur ? today() : monthRange(m)[1], repeat: 'none', createdAt: new Date().toISOString() })
}
/** Une ligne par produit et par mois, plus les frais Stripe. Relit le mois en cours, le précédent, et ceux qui manquent. */
export async function bookProducts(p: Project, key: string, money: Money[], store: ReturnType<typeof useApp>['store'], since = '') {
  const now = today(), last = lastBooked(money, p), first = [addMonths(now.slice(0, 7) + '-01', -1).slice(0, 7), last || '9999', since || '9999'].sort()[0], floor = addMonths(now.slice(0, 7) + '-01', -24).slice(0, 7), from = first < floor ? floor : first
  const r = await readPays(key, from + '-01', now); if (r.partial) throw new Error('Trop de paiements pour une seule lecture : les lignes par produit n’ont pas été mises à jour.'); if (!r.live) return r
  const months: string[] = []; for (let m = from; m <= now.slice(0, 7); m = addMonths(m + '-01', 1).slice(0, 7)) months.push(m)
  // Les ventes déjà ajoutées une par une ne sont pas comptées une seconde fois
  const mine = new Set(money.filter(m => m.id.startsWith(PAY_ID)).map(m => m.id.slice(PAY_ID.length))), { put, drop } = bookPlan(money, byProduct(r.list.map(x => mine.has(x.id) ? { ...x, amount: 0 } : x), p.id, now, new Date().toISOString()), p.id, months)
  await Promise.all(put.map(m => store.save('money', m))); if (drop.length) await store.remove(drop.map(id => ['money', id])); return r
}
/** Ajoute une tâche depuis une phrase ; renvoie false si le titre est vide */
export function useQuickAdd(projectId?: string) {
  const { data, save } = useApp()
  return (text: string, base: Partial<Task> = {}) => { const { title, ...q } = quickTask(text, data.projects, today()); if (!title) return false; save('tasks', { ...base, ...q, id: newId(), title, projectId: q.projectId ?? base.projectId ?? projectId, ...(q.repeat && { anchor: q.due }), done: false, createdAt: new Date().toISOString() }, 'Tâche ajoutée'); return true }
}
/** Aperçu de ce que YAK a compris */
export function QuickHint({ text, projectId }: { text: string; projectId?: string }) {
  const { data, project } = useApp(), q = quickTask(text, data.projects, today()), p = project(q.projectId ?? projectId)
  return <span className="qhint">{q.title && <>{q.high && <span className="pill warn">Prioritaire</span>}{p && <span className="tag"><i style={{ background: p.color }} />{p.name}</span>}{q.due && <time>{when(q.due)}</time>}{q.repeat && <span>{TASK_REPEAT[q.repeat].toLowerCase()}</span>}</>}</span>
}
export function QuickAdd({ projectId }: { projectId?: string }) {
  const [t, setT] = useState(''), add = useQuickAdd(projectId)
  return <form className="quickadd" onSubmit={e => { e.preventDefault(); if (add(t)) setT('') }}><Plus size={18} aria-hidden /><input aria-label="Ajouter une tâche en une phrase" placeholder={projectId ? 'Ajouter une tâche : « appeler le client demain »' : 'Ajouter une tâche : « appeler le client demain #dcr »'} value={t} onChange={e => setT(e.target.value)} />{t.trim() && <><QuickHint text={t} projectId={projectId} /><button className="btn sm">Ajouter</button></>}</form>
}

declare const __DEMO__: boolean
/** Enregistre un fichier sur l'ordinateur ; renvoie false là où le navigateur l'interdit, comme dans l'aperçu en ligne */
export function download(name: string, content: string | Uint8Array<ArrayBuffer>, type = 'text/csv;charset=utf-8') {
  if (__DEMO__ && window.top !== window.self) return false
  const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([content], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); return true
}
