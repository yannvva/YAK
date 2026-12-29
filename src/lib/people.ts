import type { Contact, Data } from '../types.ts'
import { cellKey, type SheetChange, type SheetOpts, type SheetPlan } from './calfile.ts'
import { fold } from './quick.ts'

const digits = (s?: string) => (s ?? '').replace(/\D/g, '').replace(/^(00)?33(?=\d{9}$)/, '0')
export const ROLES = ['Client', 'Fournisseur', 'Partenaire', 'Sous-traitant', 'Administration', 'Comptable', 'Équipe', 'Prospect']
/** Tout ce que YAK sait d'une personne : factures, devis, chantiers, rendez-vous, tâches, échanges */
export type Trace = { at: string; what: string; title: string; amount?: number; open?: boolean; late?: boolean; coll: 'money' | 'items' | 'tasks' | 'follows'; id: string }
export function traces(c: Contact, d: Data, now: string): Trace[] {
  const names = [c.name, c.org].filter((x): x is string => !!x && x.length > 2).map(fold), is = (s?: string) => !!s && names.includes(fold(s)), said = (s?: string) => !!s && names.some(n => n.length > 3 && fold(s).includes(n)), mail = c.email?.toLowerCase()
  return [...d.money.filter(m => is(m.who)).map((m): Trace => ({ at: m.date, what: m.open ? m.kind === 'income' ? 'Facture à encaisser' : 'Facture à payer' : m.kind === 'income' ? 'Payé' : 'Dépense', title: m.label, amount: m.kind === 'income' ? m.amount : -m.amount, open: m.open, late: !!m.open && !!m.due && m.due < now, coll: 'money', id: m.id })),
    ...d.items.filter(i => is(i.client)).map((i): Trace => ({ at: i.start ?? i.createdAt.slice(0, 10), what: i.type === 'piece' ? i.pk === 'facture' ? 'Facture' : i.pk === 'avoir' ? 'Avoir' : 'Devis' : i.type === 'chantier' ? 'Chantier' : i.type === 'rdv' ? 'Rendez-vous' : i.type === 'achat' ? 'Achat' : 'Fiche', title: i.title || i.ref || 'Sans titre', amount: i.amount, coll: 'items', id: i.id })),
    ...d.tasks.filter(t => is(t.who) || said(t.title) || said(t.wait)).map((t): Trace => ({ at: t.due ?? t.createdAt.slice(0, 10), what: t.done ? 'Tâche terminée' : 'Tâche', title: t.title, open: !t.done, late: !t.done && !!t.due && t.due < now, coll: 'tasks', id: t.id })),
    ...d.follows.filter(f => f.kind === 'suivi' && mail && f.mail?.toLowerCase() === mail).map((f): Trace => ({ at: f.createdAt.slice(0, 10), what: f.state === 'fait' ? 'Échange terminé' : f.state === 'attente' ? 'Tu attends sa réponse' : 'À toi de répondre', title: f.subject || 'Sans objet', open: f.state !== 'fait', late: !!f.due && f.due <= now && f.state !== 'fait', coll: 'follows', id: f.id }))].sort((a, b) => b.at.localeCompare(a.at))
}
/** Total reçu et encore dû par cette personne, factures comprises */
export const balance = (l: Trace[]) => ({ got: l.filter(x => x.coll === 'money' && !x.open && (x.amount ?? 0) > 0).reduce((n, x) => n + x.amount!, 0), due: l.filter(x => x.coll === 'money' && x.open && (x.amount ?? 0) > 0).reduce((n, x) => n + x.amount!, 0), spent: -l.filter(x => x.coll === 'money' && (x.amount ?? 0) < 0).reduce((n, x) => n + x.amount!, 0) })
/** Fiches qui semblent être la même personne : même mail, même téléphone, ou même nom dans la même entreprise */
export function dupes(l: Contact[]): Contact[][] {
  const by = new Map<string, Contact[]>(), put = (k: string, c: Contact) => by.set(k, [...(by.get(k) ?? []), c]); for (const c of l) { if (c.email) put('m' + c.email.toLowerCase(), c); const p = digits(c.phone); if (p.length > 8) put('t' + p + fold(c.name), c); put('n' + fold(c.name).trim() + '|' + fold(c.org ?? ''), c) }
  const out: Contact[][] = [], seen = new Set<string>(); for (const g of by.values()) { const u = [...new Map(g.map(c => [c.id, c])).values()]; if (u.length > 1 && !u.every(c => seen.has(c.id))) { u.forEach(c => seen.add(c.id)); out.push(u) } } return out
}
/** Garde la fiche la plus ancienne et la complète avec les autres ; les notes sont réunies */
export function merge(g: Contact[]): { keep: Contact; part: Partial<Contact>; drop: string[] } {
  const [keep, ...rest] = [...g].sort((a, b) => a.createdAt.localeCompare(b.createdAt)), part: Record<string, unknown> = {}
  for (const c of rest) for (const k of ['projectId', 'role', 'email', 'phone', 'org', 'address', 'siren', 'star'] as const) if (!keep[k] && part[k] === undefined && c[k]) part[k] = c[k]
  const extra = rest.flatMap(c => [c.email && keep.email && c.email.toLowerCase() !== keep.email.toLowerCase() ? `Autre mail : ${c.email}` : '', c.phone && keep.phone && digits(c.phone) !== digits(keep.phone) ? `Autre téléphone : ${c.phone}` : '', c.note && c.note !== keep.note ? c.note : '']).filter(Boolean); if (extra.length) part.note = [keep.note, ...extra].filter(Boolean).join('\n')
  return { keep, part, drop: rest.map(c => c.id) }
}

/* ---------- Fichiers : Excel, CSV et carnet du téléphone (vCard) ---------- */
type K = 'name' | 'first' | 'org' | 'role' | 'email' | 'phone' | 'address' | 'siren' | 'project' | 'note' | 'id'
export const CONTACT_COLS: [K, string, RegExp][] = [['name', 'Nom', /^(nom|nom complet|contact|name|full name|display name|raison sociale|last name|nom de famille)$/], ['org', 'Entreprise', /^(entreprise|societe|organisation|organization|company|organization name)/], ['role', 'Rôle', /^(role|type|fonction|metier|titre|job title|categorie)$/], ['email', 'E-mail', /mail|courriel/], ['phone', 'Téléphone', /^(tel|telephone|portable|mobile|phone)/], ['address', 'Adresse', /^adresse|^address/], ['siren', 'SIREN', /^(siren|siret)/], ['project', 'Projet', /^(projet|project|dossier)$/], ['note', 'Notes', /^(notes?|commentaires?|remarques?)$/], ['id', 'Référence YAK', /^(reference yak|id|identifiant)$/], ['first', 'Prénom', /^(prenom|first name|given name)$/]]
export function contactHead(rows: string[][]) {
  for (let head = 0; head < Math.min(10, rows.length); head++) { const h = rows[head].map(x => cellKey(x).replace(/-/g, '')), map: Partial<Record<K, number>> = {}, used = new Set<number>(); for (const exact of [true, false]) for (const [k, l, re] of CONTACT_COLS) { if (k in map) continue; const i = h.findIndex((x, i) => x && !used.has(i) && (exact ? x === cellKey(l).replace(/-/g, '') : re.test(x))); if (i >= 0) { map[k] = i; used.add(i) } } if ((map.name !== undefined || map.org !== undefined) && Object.keys(map).length > 1) return { head, map } }
  return null
}
export function contactPlan(rows: string[][], g: NonNullable<ReturnType<typeof contactHead>>, d: Data, o: SheetOpts = {}): SheetPlan {
  const names = new Map(d.projects.map(p => [cellKey(p.name), p])), unknown = new Map<string, number>(), used = new Set<string>(), seen = new Set<string>(); let samples = 0
  const list = rows.slice(g.head + 1).flatMap((r, i): SheetChange[] => {
    const cell = (k: K) => g.map[k] === undefined ? '' : (r[g.map[k]!] ?? '').trim().replace(/^'(?=[=+@])/, ''), org = cell('org'), name = [cell('first'), cell('name')].filter(Boolean).join(' ') || org; if (!r.some(x => x?.trim())) return []; if (/^exemple\s*:/i.test(name)) { samples++; return [] }
    const at = { row: g.head + i + 2, title: name || 'Sans nom', date: '', tag: cell('role'), coll: 'contacts' as const, part: {}, diff: [], fresh: true }, bad = (skip: string): SheetChange[] => [{ ...at, skip, bad: true }]; if (!name) return bad('nom manquant')
    const email = cell('email').split(/[,;\s]+/)[0], warn: string[] = [], okMail = !email || /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email); if (!okMail) warn.push(`e-mail illisible : ${email.slice(0, 40)}`)
    const pn = cell('project'); let projectId = o.only; if (pn && !/^-$/.test(pn)) { const p = names.get(cellKey(pn)), a = o.alias?.[pn]; if (p) projectId = p.id; else if (a !== undefined) projectId = a || undefined; else { unknown.set(pn, (unknown.get(pn) ?? 0) + 1); return bad(`projet inconnu : ${pn.slice(0, 40)}`) } }
    const tel = digits(cell('phone')), id = cell('id'), old = d.contacts.find(c => c.id === id && !!id) ?? d.contacts.find(c => !used.has(c.id) && (okMail && email && c.email?.toLowerCase() === email.toLowerCase() || !email && tel.length > 8 && digits(c.phone) === tel || fold(c.name) === fold(name) && fold(c.org ?? '') === fold(org === name ? c.org ?? '' : org))); if (old) used.add(old.id)
    const v: Record<string, string | undefined> = { name, org: org && org !== name ? org : undefined, role: cell('role'), email: okMail ? email : '', phone: cell('phone'), address: cell('address'), siren: cell('siren').replace(/\D/g, '').slice(0, 9), note: cell('note'), ...(pn || !old ? { projectId } : {}) }
    const part = Object.fromEntries(Object.entries(v).filter(([k, x]) => x && (!old || String((old as any)[k] ?? '') !== x))), L: Record<string, string> = { name: 'Nom', org: 'Entreprise', role: 'Rôle', email: 'E-mail', phone: 'Téléphone', address: 'Adresse', siren: 'SIREN', note: 'Notes', projectId: 'Projet' }, diff = old ? Object.keys(part).map(k => `${L[k]} : ${k === 'projectId' ? d.projects.find(p => p.id === (old as any)[k])?.name ?? 'vide' : String((old as any)[k] ?? 'vide').slice(0, 40)} → ${k === 'projectId' ? d.projects.find(p => p.id === part[k])?.name : String(part[k]).slice(0, 40)}`) : []
    const mark = (email || tel || '') + fold(name), dup = !old && seen.has(mark); seen.add(mark); const no = o.can && Object.keys(part).length && !o.can('contacts', { projectId: old?.projectId ?? projectId }) ? 'dossier en lecture seule' : undefined
    return [{ ...at, id: old?.id, projectId: projectId ?? old?.projectId, part, diff, fresh: !old, ...(dup && { dup }), ...(warn.length && { warn: warn.join(', ') }), ...(no && { bad: true }), skip: no ?? (old && !diff.length ? 'déjà à jour' : undefined) }]
  }); return { list, unknown: [...unknown], samples }
}
export const contactRows = (d: Data, only?: string) => d.contacts.filter(c => !only || c.projectId === only).sort((a, b) => a.name.localeCompare(b.name)).map(c => [c.name, c.org, c.role, c.email, c.phone, c.address, c.siren, d.projects.find(p => p.id === c.projectId)?.name, c.note, c.id])
/** Carnet d'adresses du téléphone (.vcf) vers des lignes de tableau */
export function vcfRows(text: string): string[][] {
  const t = text.replace(/\r?\n[ \t]/g, ''), un = (s: string) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim(), qp = (l: string, v: string) => /quoted-printable/i.test(l) ? new TextDecoder().decode(Uint8Array.from(v.replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), c => c.charCodeAt(0))) : v
  return [CONTACT_COLS.slice(0, 9).map(c => c[1]), ...t.split(/^BEGIN:VCARD/im).slice(1).flatMap(b => { const get = (k: string) => { const m = b.match(new RegExp(`^(?:item\\d+\\.)?${k}((?:;[^:\\n]*)?):(.*)$`, 'im')); return m ? un(qp(m[1], m[2])) : '' }, n = get('N').split(';'), name = get('FN') || [n[1], n[0]].filter(Boolean).join(' '), org = get('ORG').split(';')[0]; return name || org ? [[name || org, org, get('TITLE'), get('EMAIL'), get('TEL'), get('ADR').split(';').filter(Boolean).join(', '), '', '', get('NOTE')]] : [] })]
}
export const toVcf = (l: Contact[]) => { const e = (s: string) => s.replace(/[\\,;]/g, x => '\\' + x).replace(/\r?\n/g, '\\n'); return l.map(c => ['BEGIN:VCARD', 'VERSION:3.0', `FN:${e(c.name)}`, `N:${e(c.name)};;;;`, c.org && `ORG:${e(c.org)}`, c.role && `TITLE:${e(c.role)}`, c.email && `EMAIL;TYPE=INTERNET:${e(c.email)}`, c.phone && `TEL;TYPE=CELL:${e(c.phone)}`, c.address && `ADR:;;${e(c.address)};;;;`, c.note && `NOTE:${e(c.note)}`, 'END:VCARD'].filter(Boolean).join('\r\n')).join('\r\n') + '\r\n' }
