import { num } from './amazon.ts'
import { fold } from './quick.ts'
import { cellKey, dateOf, type SheetChange, type SheetPlan, type SheetOpts } from './calfile.ts'
import type { Data, Money } from '../types.ts'

/** Les mouvements d'argent dans un tableau : mêmes colonnes à l'export et à l'import */
type Key = 'kind' | 'project' | 'label' | 'amount' | 'date' | 'who' | 'ref' | 'cat' | 'vat' | 'paid' | 'due' | 'repeat' | 'end' | 'doc' | 'id'
export const MONEY_COLS: [Key, string, RegExp][] = [
  ['kind', 'Sens', /^(sens|type|nature|revenu ou depense)$/], ['project', 'Projet', /^(projet|project|dossier|site|activite)$/], ['label', 'Libellé', /^(libelle|intitule|designation|objet|description|motif|titre|produit)$/], ['amount', 'Montant TTC (€)', /^(montant|total|ttc|somme|prix|montant ttc|total ttc)/], ['date', 'Date', /^(date|date de facture|date d.?operation|le|jour)$/],
  ['who', 'Client ou fournisseur', /^(client|fournisseur|tiers|beneficiaire|client ou fournisseur|avec qui)/], ['ref', 'N° de facture', /^(n°|no|num|numero|reference facture|ref facture|facture|piece)/], ['cat', 'Poste', /^(poste|categorie|compte|rubrique)/], ['vat', 'TVA (%)', /^(tva|taux)/],
  ['paid', 'Payé', /^(paye|payee|regle|encaisse|statut|etat)/], ['due', 'À payer avant le', /^(a payer|echeance|date limite)/], ['repeat', 'Répétition', /^(repetition|recurrence|frequence|abonnement)/], ['end', 'Arrêté le', /^(arrete|fin|date de fin|resilie)/], ['doc', 'Lien de la facture', /^(lien|url|justificatif)/], ['id', 'Référence YAK', /^(reference yak|identifiant|id|ref yak)/],
]
const REPEATS: [Money['repeat'], string][] = [['none', 'Une seule fois'], ['monthly', 'Tous les mois'], ['quarterly', 'Tous les 3 mois'], ['yearly', 'Tous les ans']]
export type MoneyRow = (string | number | undefined | { d: string })[]
export function moneyRows(d: Data, only?: string): MoneyRow[] {
  return d.money.filter(m => !only || m.projectId === only).sort((a, b) => b.date.localeCompare(a.date) || a.label.localeCompare(b.label)).map(m => [m.kind === 'income' ? 'Revenu' : 'Dépense', d.projects.find(p => p.id === m.projectId)?.name, m.label, m.amount / 100, { d: m.date }, m.who, m.ref, m.cat, m.vat, m.open ? 'Non' : 'Oui', m.due && { d: m.due }, m.repeat === 'none' ? undefined : REPEATS.find(r => r[0] === m.repeat)![1], m.end && { d: m.end }, m.doc, m.id])
}
export function moneyHead(rows: string[][]) {
  for (let head = 0; head < Math.min(15, rows.length); head++) {
    const h = rows[head].map(cellKey), map: Partial<Record<Key | 'credit' | 'debit', number>> = {}, used = new Set<number>()
    for (const exact of [true, false]) for (const [k, l, re] of MONEY_COLS) { if (k in map) continue; const i = h.findIndex((x, i) => x && !used.has(i) && (exact ? x === cellKey(l) : re.test(x))); if (i >= 0) { map[k] = i; used.add(i) } }
    // Un relevé de banque a deux colonnes, une par sens
    for (const [k, re] of [['credit', /^(credit|revenu|recette|encaissement|entree)s?$/], ['debit', /^(debit|depense|decaissement|sortie)s?$/]] as const) { const i = h.findIndex((x, i) => !used.has(i) && re.test(x)); if (i >= 0) { map[k] = i; used.add(i) } }
    if (map.label !== undefined && map.date !== undefined && (map.amount !== undefined || map.credit !== undefined || map.debit !== undefined)) return { head, map }
  }
  return null
}
const eur = (n: number) => `${(n / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2 })} €`, fr = (s?: string) => s ? s.split('-').reverse().join('/') : 'vide', NAMES: Record<string, string> = { label: 'Libellé', amount: 'Montant', date: 'Date', who: 'Client ou fournisseur', ref: 'N° de facture', cat: 'Poste', vat: 'TVA', due: 'À payer avant le', repeat: 'Répétition', end: 'Arrêté le', doc: 'Lien', kind: 'Sens', open: 'Payé', projectId: 'Projet' }
export function moneyPlan(rows: string[][], g: NonNullable<ReturnType<typeof moneyHead>>, d: Data, now: string, o: SheetOpts = {}): SheetPlan {
  const names = new Map(d.projects.map(p => [cellKey(p.name), p])), byId = new Map(d.money.map(m => [m.id, m])), used = new Set<string>(), seen = new Set<string>(), unknown = new Map<string, number>(); let samples = 0
  const cell = (r: string[], k: Key | 'credit' | 'debit') => g.map[k] === undefined ? '' : (r[g.map[k]!] ?? '').trim().replace(/^'(?=[=+@])/, ''), body = rows.slice(g.head + 1), refs = new Set(body.map(r => cell(r, 'id')).filter(x => byId.has(x)))
  const list = body.flatMap((r, i): SheetChange[] => {
    const label = cell(r, 'label').slice(0, 300); if (!r.some(x => x?.trim())) return []; if (/^exemple\s*:/i.test(label)) { samples++; return [] } if (/^(total|sous-total|solde)( general| ttc| ht| au .*| initial| final| precedent)?$/.test(fold(label))) return []
    const id = cell(r, 'id'), hit = byId.get(id), at = { row: g.head + i + 2, title: label || hit?.label || 'Sans libellé', date: '', coll: 'money' as const, tag: '', part: {}, diff: [], fresh: true }, bad = (skip: string): SheetChange[] => [{ ...at, skip, bad: true }]
    if (!label && !hit) return bad('libellé manquant'); if (hit && used.has(id)) return bad('référence déjà utilisée plus haut dans le fichier')
    const warn: string[] = [], v: Partial<Record<keyof Money, any>> = {}, name = cell(r, 'project'); let projectId = hit?.projectId
    if (/^([-–—]|sans projet|aucun)$/i.test(name)) projectId = undefined; else if (name) { const p = names.get(cellKey(name)), a = o.alias?.[name]; if (p) projectId = p.id; else if (a !== undefined) projectId = a || undefined; else { unknown.set(name, (unknown.get(name) ?? 0) + 1); return bad(`projet inconnu : ${name.slice(0, 40)}`) } } else if (!hit) projectId = o.only
    if (o.only && projectId !== o.only) return [{ ...at, projectId, skip: 'autre projet' }]
    const raw = cell(r, 'amount'), cr = num(cell(r, 'credit')), db = num(cell(r, 'debit')), n = raw ? num(raw) : cr ? Math.abs(cr) : db ? -Math.abs(db) : undefined; if (n === undefined && (raw || !hit)) return bad(raw ? `montant illisible : ${raw.slice(0, 20)}` : 'montant manquant'); if (n === 0) return bad('montant à zéro')
    if (n !== undefined) v.amount = Math.round(Math.abs(n) * 100)
    const k = cellKey(cell(r, 'kind')); v.kind = /^(rev|rec|entr|cred|vente|encaiss|\+)/.test(k) ? 'income' : /^(dep|sort|deb|achat|charge|-)/.test(k) ? 'expense' : cr ? 'income' : db || n !== undefined && n < 0 ? 'expense' : hit?.kind ?? o.sens; if (!v.kind) return bad('sens manquant : Revenu ou Dépense')
    const rd = cell(r, 'date'), date = dateOf(rd); if (!date && (rd || !hit)) return bad(rd ? `date illisible : ${rd.slice(0, 20)}` : 'date manquante'); if (date) { if (+date.slice(0, 4) < 2000 || +date.slice(0, 4) > 2100) return bad(`année à vérifier : ${date.slice(0, 4)}`); v.date = date }
    if (label) v.label = label
    const off = (s: string) => /^[-–—]$/.test(s)
    for (const f of ['who', 'ref', 'cat', 'doc'] as const) { const x = cell(r, f); if (!x) continue; if (f === 'doc' && !off(x) && !/^https?:\/\//i.test(x)) { warn.push('lien ignoré : il doit commencer par https://'); continue } v[f] = off(x) ? undefined : x.slice(0, f === 'doc' ? 2000 : 200) }
    const tv = cell(r, 'vat'); if (tv) { let x = off(tv) ? undefined : num(tv); if (x !== undefined && x > 0 && x < 1 && !/%/.test(tv)) x = Math.round(x * 1000) / 10; if (x !== undefined && (x < 0 || x > 30)) warn.push(`TVA à vérifier : ${tv.slice(0, 12)}`); else if (x === undefined && !off(tv)) warn.push(`TVA illisible : ${tv.slice(0, 12)}`); else v.vat = x }
    for (const f of ['due', 'end'] as const) { const x = cell(r, f); if (!x) continue; const y = off(x) ? undefined : dateOf(x); if (!y && !off(x)) warn.push(`date illisible : ${x.slice(0, 20)}`); else v[f] = y }
    const rp = cellKey(cell(r, 'repeat')); if (rp) { const x = REPEATS.find(y => cellKey(y[1]) === rp)?.[0] ?? (/3 mois|trimestr/.test(rp) ? 'quarterly' : /mois|mensuel/.test(rp) ? 'monthly' : /\ban\b|annuel/.test(rp) ? 'yearly' : /^([-–—]|non|aucune|jamais)$/.test(rp) ? 'none' : undefined); if (x) v.repeat = x; else warn.push('répétition inconnue') }
    const pd = cellKey(cell(r, 'paid')); let open = hit?.open ?? false; if (pd) { const x = /^(non|a payer|a encaisser|en attente|impaye|non regle)/.test(pd) ? true : /^(oui|paye|regle|encaisse|ok|x)/.test(pd) ? false : undefined; if (x === undefined) warn.push('Payé : écris Oui ou Non'); else open = x }
    if (open && (v.repeat ?? hit?.repeat ?? 'none') !== 'none') { warn.push('un abonnement ne peut pas être en attente'); open = false }
    if (!open && !hit?.open) delete v.due; if ((v.repeat ?? hit?.repeat ?? 'none') === 'none') delete v.end
    if (v.due && v.due < (date ?? hit!.date)) { warn.push('date limite avant la facture, ignorée'); delete v.due } if (v.end && v.end < (date ?? hit!.date)) { warn.push('arrêt avant le début, ignoré'); delete v.end }
    v.open = open || undefined; if (projectId !== hit?.projectId) v.projectId = projectId
    const day = date ?? hit!.date, eq = (a?: string, b?: string) => fold(a ?? '') === fold(b ?? '')
    const old = hit ?? d.money.find(m => !used.has(m.id) && !refs.has(m.id) && (m.projectId ?? '') === (projectId ?? '') && m.kind === v.kind && (v.ref ? eq(m.ref, v.ref) && m.amount === v.amount : eq(m.label, label) && m.amount === v.amount && m.date === day)); if (old) used.add(old.id)
    // Payée depuis le tableau : la date de facture est gardée, l'argent compte à la date écrite
    if (old?.open && !open) { v.issued = old.issued ?? old.date; v.due = undefined; if (day === old.date) { v.date = now; if (!cell(r, 'due')) warn.push('payée : comptée à la date d’aujourd’hui') } }
    const part = Object.fromEntries(Object.entries(v).filter(([f, x]) => old ? JSON.stringify((old as any)[f] ?? null) !== JSON.stringify(x ?? null) : x !== undefined)); if (old && 'date' in part && old.anchor) part.anchor = undefined; if (old && old.repeat !== 'none' && 'amount' in part) warn.push('le nouveau prix s’applique aussi au passé')
    const show = (f: string, x: any) => x === undefined || x === null || x === '' ? f === 'open' ? 'Oui' : 'vide' : f === 'amount' ? eur(x) : f === 'open' ? 'Non' : f === 'kind' ? x === 'income' ? 'Revenu' : 'Dépense' : f === 'projectId' ? d.projects.find(p => p.id === x)?.name ?? 'vide' : f === 'repeat' ? REPEATS.find(y => y[0] === x)![1] : f === 'vat' ? `${x} %` : ['date', 'due', 'end'].includes(f) ? fr(x) : String(x).slice(0, 40)
    const diff = old ? Object.keys(part).filter(f => NAMES[f]).map(f => `${NAMES[f]} : ${show(f, (old as any)[f])} → ${show(f, part[f])}`) : [], mark = `${v.kind}|${projectId ?? ''}|${fold(label)}|${day}|${v.amount}|${v.ref ?? ''}`, dup = !old && (seen.has(mark) || !!id); seen.add(mark); if (id && !hit) warn.push('référence inconnue, supprimée de YAK ?')
    // Déjà comptées par la lecture automatique de Stripe
    if (!old && v.kind === 'income' && projectId && d.projects.find(p => p.id === projectId)?.stripeBook && /stripe|^ventes?\b/.test(fold(label))) warn.push('déjà reporté par Stripe ?')
    const no = o.can && Object.keys(part).length && (!o.can('money', { projectId }) || old && !o.can('money', old)) ? 'dossier en lecture seule' : undefined
    return [{ ...at, title: label || old!.label, date: day, tag: (v.kind === 'income' ? '+ ' : '− ') + eur(v.amount ?? old!.amount), id: old?.id, projectId, part, diff, fresh: !old, ...(dup && { dup }), ...(warn.length && { warn: warn.join(', ') }), ...(no && { bad: true }), skip: no ?? (old && !diff.length ? 'déjà à jour' : undefined) }]
  })
  return { list, unknown: [...unknown], samples }
}
export const moneyNew = (c: SheetChange, id: string, at: string) => ({ repeat: 'none', ...c.part, ...((c.part.repeat ?? 'none') !== 'none' && { anchor: c.date }), id, createdAt: at }) as unknown as Money
