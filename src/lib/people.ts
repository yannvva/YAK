import type { Contact, Data } from '../types.ts'
import { cellKey, type SheetChange, type SheetOpts, type SheetPlan } from './calfile.ts'
import { fold } from './quick.ts'
import { luhn } from './company.ts'

const digits = (s?: string) => (s ?? '').replace(/\D/g, '').replace(/^(00)?33(?=\d{9}$)/, '0')
export const ROLES = ['Client', 'Fournisseur', 'Partenaire', 'Sous-traitant', 'Administration', 'Comptable', 'Équipe', 'Prospect']
/** Tout ce que YAK sait d'une personne : factures, devis, chantiers, rendez-vous, tâches, échanges */
export type Trace = { at: string; what: string; title: string; amount?: number; open?: boolean; late?: boolean; coll: 'money' | 'items' | 'tasks' | 'follows'; id: string }
/** Textes déjà mis en minuscules sans accents, une seule fois par état des données : la page reste rapide avec des centaines de contacts */
type Ready = { who: Map<string, Data['money']>; client: Map<string, Data['items']>; tasks: { t: Data['tasks'][number]; who: string; text: string }[] }
const READY = new WeakMap<Data, Ready>()
function ready(d: Data): Ready {
  const old = READY.get(d); if (old) return old; const by = <T,>(l: T[], k: (x: T) => string | undefined) => { const m = new Map<string, T[]>(); for (const x of l) { const v = k(x); if (v) { const f = fold(v), a = m.get(f); if (a) a.push(x); else m.set(f, [x]) } } return m }
  const r: Ready = { who: by(d.money, m => m.who), client: by(d.items, i => i.client), tasks: d.tasks.map(t => ({ t, who: fold(t.who ?? ''), text: `${fold(t.title)}\n${fold(t.wait ?? '')}` })) }; READY.set(d, r); return r
}
export function traces(c: Contact, d: Data, now: string): Trace[] {
  const r = ready(d), names = [...new Set([c.name, c.org].filter((x): x is string => !!x && x.length > 2).map(fold))], long = names.filter(n => n.length > 3), mail = c.email?.toLowerCase()
  return [...names.flatMap(n => r.who.get(n) ?? []).map((m): Trace => ({ at: m.date, what: m.open ? m.kind === 'income' ? 'Facture à encaisser' : 'Facture à payer' : m.kind === 'income' ? 'Payé' : 'Dépense', title: m.label, amount: m.kind === 'income' ? m.amount : -m.amount, open: m.open, late: !!m.open && !!m.due && m.due < now, coll: 'money', id: m.id })),
    ...names.flatMap(n => r.client.get(n) ?? []).map((i): Trace => ({ at: i.start ?? i.createdAt.slice(0, 10), what: i.type === 'piece' ? i.pk === 'facture' ? 'Facture' : i.pk === 'avoir' ? 'Avoir' : i.got ? 'Devis reçu' : 'Devis' : i.type === 'chantier' ? 'Chantier' : i.type === 'rdv' ? 'Rendez-vous' : i.type === 'achat' ? 'Achat' : 'Fiche', title: i.title || i.ref || 'Sans titre', amount: i.amount, coll: 'items', id: i.id })),
    ...r.tasks.filter(x => !!x.who && names.includes(x.who) || long.some(n => x.text.includes(n))).map(({ t }): Trace => ({ at: t.due ?? t.createdAt.slice(0, 10), what: t.done ? 'Tâche terminée' : 'Tâche', title: t.title, open: !t.done, late: !t.done && !!t.due && t.due < now, coll: 'tasks', id: t.id })),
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
  for (const c of rest) for (const k of ['projectId', 'role', 'email', 'phone', 'phone2', 'org', 'job', 'address', 'siren', 'tva', 'web', 'star'] as const) if (!keep[k] && part[k] === undefined && c[k]) part[k] = c[k]
  const extra = rest.flatMap(c => [c.email && keep.email && c.email.toLowerCase() !== keep.email.toLowerCase() ? `Autre mail : ${c.email}` : '', c.phone && keep.phone && digits(c.phone) !== digits(keep.phone) ? `Autre téléphone : ${c.phone}` : '', c.note && c.note !== keep.note ? c.note : '']).filter(Boolean); if (extra.length) part.note = [keep.note, ...extra].filter(Boolean).join('\n')
  return { keep, part, drop: rest.map(c => c.id) }
}

/* ---------- Fichiers : Excel, CSV et carnet du téléphone (vCard) ---------- */
type K = 'name' | 'first' | 'org' | 'role' | 'job' | 'email' | 'phone' | 'phone2' | 'address' | 'zip' | 'city' | 'siren' | 'tva' | 'web' | 'project' | 'note' | 'id'
/** Colonnes du fichier, dans l'ordre du modèle Excel ; « Prénom » est accepté à l'import */
export const CONTACT_COLS: [K, string, RegExp][] = [['name', 'Nom complet', /^(nom|nom complet|contact|name|full name|display name|raison sociale|last name|nom de famille|client)$/], ['role', 'Type', /^(type|role|categorie|relation|type de contact)$/], ['org', 'Entreprise', /^(entreprise|societe|organisation|organization|company|organization name)/], ['job', 'Fonction', /^(fonction|metier|poste|titre|job title)$/], ['email', 'E-mail', /mail|courriel/], ['phone', 'Téléphone', /^(tel|telephone|portable|mobile|phone)/], ['phone2', 'Autre téléphone', /^(autre tel|telephone 2|tel 2|fixe|standard|bureau|phone 2|telephone fixe|tel fixe|business phone)/], ['address', 'Adresse', /^adresse|^address|^rue$/], ['zip', 'Code postal', /^(code postal|cp|zip|postal code)/], ['city', 'Ville', /^(ville|commune|city)$/], ['siren', 'SIREN', /^(siren|siret)/], ['tva', 'N° de TVA', /tva|vat/], ['web', 'Site web', /^(site|site web|site internet|web|website|url)$/], ['project', 'Projet', /^(projet|project|dossier)$/], ['note', 'Notes', /^(notes?|commentaires?|remarques?)$/], ['id', 'Référence YAK', /^(reference yak|id|identifiant)$/], ['first', 'Prénom', /^(prenom|first name|given name)$/]]
/** Excel retire le zéro de tête d'un numéro ou d'un code postal : on le remet */
const tel0 = (s: string) => /^[1-9]\d{8}$/.test(s.replace(/[\s.-]/g, '')) ? '0' + s.replace(/[\s.-]/g, '') : s, zip0 = (s: string) => /^\d{4}$/.test(s) ? '0' + s : s
export const splitAddress = (a?: string): [string, string, string] => { const m = a?.match(/^([\s\S]*?)[,\s]*\b(\d{5})\s+([^,\d][^,]*?)\s*$/); return m ? [m[1].trim(), m[2], m[3].trim()] : [a ?? '', '', ''] }
const joinAddress = (a: string, z: string, c: string) => [a, [z, c].filter(Boolean).join(' ')].filter(Boolean).join(', ')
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
    const was = splitAddress(old?.address), ad = [cell('address'), zip0(cell('zip')), cell('city')], wipe = ad[0] === '-', num = cell('siren').replace(/\D/g, ''); if (num && !luhn(num)) warn.push(`SIREN à vérifier : ${num}`)
    const v: Record<string, string | undefined> = { name, org: org && org !== name ? org : undefined, role: cell('role'), job: cell('job'), email: okMail ? email : '', phone: tel0(cell('phone')), phone2: tel0(cell('phone2')), address: wipe ? '-' : ad.some(Boolean) ? ad[1] || ad[2] ? joinAddress(ad[0] || was[0], ad[1] || was[1], ad[2] || was[2]) : ad[0] : '', siren: cell('siren') === '-' ? '-' : num.slice(0, 9), tva: cell('tva').replace(/\s/g, ''), web: cell('web'), note: cell('note'), ...(pn || !old ? { projectId } : {}) }
    const part = Object.fromEntries(Object.entries(v).filter(([k, x]) => x && (x === '-' ? !!old && !!(old as any)[k] && k !== 'name' : !old || String((old as any)[k] ?? '') !== x)).map(([k, x]) => [k, x === '-' ? undefined : x])), L: Record<string, string> = { name: 'Nom', org: 'Entreprise', role: 'Type', job: 'Fonction', email: 'E-mail', phone: 'Téléphone', phone2: 'Autre téléphone', tva: 'N° de TVA', web: 'Site web', address: 'Adresse', siren: 'SIREN', note: 'Notes', projectId: 'Projet' }, diff = old ? Object.keys(part).map(k => `${L[k]} : ${k === 'projectId' ? d.projects.find(p => p.id === (old as any)[k])?.name ?? 'vide' : String((old as any)[k] ?? 'vide').slice(0, 40)} → ${k === 'projectId' ? d.projects.find(p => p.id === part[k])?.name : part[k] === undefined ? 'effacé' : String(part[k]).slice(0, 40)}`) : []
    const mark = (email || tel || '') + fold(name), dup = !old && seen.has(mark); seen.add(mark); const no = o.can && Object.keys(part).length && !o.can('contacts', { projectId: old?.projectId ?? projectId }) ? 'dossier en lecture seule' : undefined
    return [{ ...at, id: old?.id, projectId: projectId ?? old?.projectId, part, diff, fresh: !old, ...(dup && { dup }), ...(warn.length && { warn: warn.join(', ') }), ...(no && { bad: true }), skip: no ?? (old && !diff.length ? 'déjà à jour' : undefined) }]
  }); return { list, unknown: [...unknown], samples }
}
export const contactRows = (d: Data, only?: string) => d.contacts.filter(c => !only || c.projectId === only).sort((a, b) => a.name.localeCompare(b.name)).map(c => { const [a, z, v] = splitAddress(c.address); return [c.name, c.role, c.org, c.job, c.email, c.phone, c.phone2, a, z, v, c.siren, c.tva, c.web, d.projects.find(p => p.id === c.projectId)?.name, c.note, c.id].map(x => x || undefined) })
/** Carnet d'adresses du téléphone (.vcf) vers des lignes de tableau */
export function vcfRows(text: string): string[][] {
  const t = text.replace(/\r?\n[ \t]/g, ''), un = (s: string) => s.replace(/\\n/gi, ' ').replace(/\\([,;\\])/g, '$1').trim(), qp = (l: string, v: string) => /quoted-printable/i.test(l) ? new TextDecoder().decode(Uint8Array.from(v.replace(/=([0-9A-F]{2})/gi, (_, h) => String.fromCharCode(parseInt(h, 16))), c => c.charCodeAt(0))) : v
  return [['Nom complet', 'Entreprise', 'Fonction', 'E-mail', 'Téléphone', 'Adresse', 'Site web', 'Type', 'Notes'], ...t.split(/^BEGIN:VCARD/im).slice(1).flatMap(b => { const get = (k: string) => { const m = b.match(new RegExp(`^(?:item\\d+\\.)?${k}((?:;[^:\\n]*)?):(.*)$`, 'im')); return m ? un(qp(m[1], m[2])) : '' }, n = get('N').split(';'), name = get('FN') || [n[1], n[0]].filter(Boolean).join(' '), org = get('ORG').split(';')[0]; return name || org ? [[name || org, org, get('TITLE'), get('EMAIL'), get('TEL'), get('ADR').split(';').filter(Boolean).join(', '), get('URL'), '', get('NOTE')]] : [] })]
}
export const toVcf = (l: Contact[]) => { const e = (s: string) => s.replace(/[\\,;]/g, x => '\\' + x).replace(/\r?\n/g, '\\n'); return l.map(c => ['BEGIN:VCARD', 'VERSION:3.0', `FN:${e(c.name)}`, `N:${e(c.name)};;;;`, c.org && `ORG:${e(c.org)}`, (c.job || c.role) && `TITLE:${e(c.job || c.role!)}`, c.email && `EMAIL;TYPE=INTERNET:${e(c.email)}`, c.phone && `TEL;TYPE=CELL:${e(c.phone)}`, c.phone2 && `TEL;TYPE=WORK:${e(c.phone2)}`, c.web && `URL:${e(c.web)}`, c.address && `ADR:;;${e(c.address)};;;;`, c.note && `NOTE:${e(c.note)}`, 'END:VCARD'].filter(Boolean).join('\r\n')).join('\r\n') + '\r\n' }
