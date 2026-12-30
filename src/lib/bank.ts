import { fold } from './quick.ts'
import { redact } from './clean.ts'
import { toDate } from './importer.ts'
import { addDays, daysBetween, occurrences } from './logic.ts'
import type { Data, Money } from '../types.ts'

/*
 * Relevé bancaire : lu dans le navigateur, jamais envoyé.
 * Chaque ligne est d'abord rapprochée de ce qui existe (facture en attente, mouvement déjà noté, ventes Stripe),
 * et n'est proposée comme nouvelle que si rien ne lui correspond. Relire le même fichier n'ajoute rien.
 */
export type Line = { key: string; date: string; /** libellé lisible, sans numéro de carte ni IBAN */ label: string; raw: string; /** centimes, négatif pour une sortie */ amount: number }
export type Statement = { lines: Line[]; balance?: { amount: number; date: string }; /** lignes du fichier non comprises */ odd: string[] }
export type State = 'facture' | 'acompte' | 'note' | 'neuf' | 'ecarte' | 'vu'
export type Match = { line: Line; state: State; /** mouvement concerné */ m?: Money; /** explication courte */ why?: string; /** à confirmer par la personne : pas coché d'office */ doubt?: boolean; cat?: string; projectId?: string; who?: string }

const hash = (s: string) => { let h = 5381; for (let i = 0; i < s.length; i++) h = (h * 33 ^ s.charCodeAt(i)) >>> 0; return h.toString(36) }
/** « 1 234,56 », « -1.234,56 », « 1,234.56 », « (12,00) », « 12,00- », en centimes */
export function cents(s: string): number | undefined {
  let t = s.replace(/[\s\u00a0\u202f€]|EUR/gi, '').replace(/[−–]/g, '-'); if (!t) return
  const neg = /^-|-$|^\(.*\)$/.test(t); t = t.replace(/^[+-]|-$|[()]/g, ''); if (!/^[\d.,']+$/.test(t)) return
  t = t.replace(/'/g, ''); const c = t.lastIndexOf(','), d = t.lastIndexOf('.'), at = Math.max(c, d), alone = c < 0 || d < 0, tail = t.length - at - 1
  // Un seul séparateur suivi de trois chiffres sépare des milliers
  if (at >= 0 && !(alone && tail === 3 && (t.match(/[.,]/g) ?? []).length >= 1 && !/^0/.test(t))) t = t.slice(0, at).replace(/[.,]/g, '') + '.' + t.slice(at + 1); else t = t.replace(/[.,]/g, '')
  const n = Number(t); return Number.isFinite(n) ? Math.round(n * 100) * (neg ? -1 : 1) : undefined
}
/** « PRLV SEPA OVH SAS REF 123 » devient « Ovh sas » */
export function cleanLabel(raw: string): string {
  const t = redact(raw).replace(/\[[^\]]*masqué\]/g, ' ').replace(/\b(prlv|prelevement|prélèvement|vir(ement)?s?|virt|sepa|inst(antane|antané)?|recu|reçu|emis|émis|en faveur de|paiement|achat|carte|cb|ref(erence)?|mandat|emetteur|motif|facture carte|en votre faveur|par|du)\b[ .:*]*/gi, ' ').replace(/\b\d{1,2}[/.-]\d{1,2}([/.-]\d{2,4})?\b/g, ' ').replace(/\b(?=[A-Z0-9-]*\d)[A-Z0-9-]{9,}\b/g, ' ').replace(/\b[xX*]{1,4}\d{3,4}\b/g, ' ').replace(/\b(0[1-9]|[12]\d|3[01])(0[1-9]|1[0-2])\d{2}\b/g, ' ').replace(/[*_|]+/g, ' ').replace(/(^|\s)\/(?=[A-Z]+\b)?/g, ' ').replace(/\s+/g, ' ').trim().replace(/^(de|a|à|par|pour|x\d+)\s+/i, '')
  const x = t.length < 2 ? redact(raw).replace(/\s+/g, ' ').trim() : t; return (x === x.toUpperCase() ? x.charAt(0) + x.slice(1).toLowerCase() : x).slice(0, 120)
}
function finish(l: { date: string; raw: string; amount: number; id?: string }[]): Line[] {
  // Deux achats identiques le même jour gardent chacun leur clé
  const n = new Map<string, number>(); return l.map(x => { const base = x.id ? `f${x.id}` : `${x.date}|${x.amount}|${fold(x.raw).replace(/\s+/g, ' ').trim()}`, k = n.get(base) ?? 0; n.set(base, k + 1); return { key: `b${hash(base)}${hash([...base].reverse().join(''))}-${k}`, date: x.date, label: cleanLabel(x.raw), raw: x.raw, amount: x.amount } })
}
const ofxDate = (s: string) => toDate(s.replace(/^(\d{4})(\d{2})(\d{2}).*$/, '$1-$2-$3'))
/** Fichiers OFX et QFX : le format que toutes les banques savent exporter */
export function readOfx(t: string): Statement {
  const get = (b: string, k: string) => b.match(new RegExp(`<${k}>([^<\\r\\n]*)`, 'i'))?.[1].replace(/&amp;/g, '&').replace(/&(lt|gt|quot|apos|nbsp);/g, ' ').trim() ?? '', odd: string[] = []
  const l = t.split(/<STMTTRN>/i).slice(1).flatMap(b0 => { const b = b0.split(/<\/STMTTRN>|<\/BANKTRANLIST>/i)[0], date = ofxDate(get(b, 'DTPOSTED')), s = get(b, 'TRNAMT').replace(/\s/g, ''), n = /^[+-]?\d*[.,]?\d+$/.test(s) ? Math.round(Number(s.replace(',', '.')) * 100) : undefined, name = get(b, 'NAME'), memo = get(b, 'MEMO'), raw = [name, memo && !name.includes(memo) ? memo : ''].filter(Boolean).join(' ') || 'Sans libellé'; if (!date || !n) { odd.push(raw.slice(0, 80)); return [] } return [{ date, raw, amount: n, id: get(b, 'FITID') || undefined }] })
  // Certaines banques donnent le même identifiant à toutes les lignes : on ne s'y fie que s'il est unique
  const ids = l.map(x => x.id).filter(Boolean), sure = new Set(ids).size === l.length, end = t.match(/<LEDGERBAL>([\s\S]*?)(<\/LEDGERBAL>|<AVAILBAL>|$)/i)?.[1] ?? '', b = Number(get(end, 'BALAMT').replace(',', '.')), bd = ofxDate(get(end, 'DTASOF'))
  return { lines: finish(sure ? l : l.map(x => ({ ...x, id: undefined }))), odd, ...(get(end, 'BALAMT') && Number.isFinite(b) && bd && { balance: { amount: Math.round(b * 100), date: bd } }) }
}
/** Fichiers QIF, encore proposés par quelques banques */
export function readQif(t: string): Statement {
  const odd: string[] = [], l = t.split(/^\^\s*$/m).flatMap(b => { const f = (k: string) => b.match(new RegExp(`^${k}(.*)$`, 'm'))?.[1].trim() ?? '', date = toDate(f('D').replace(/'/g, '/')), n = cents(f('T')), raw = [f('P'), f('M')].filter(Boolean).join(' '); if (!f('T') && !f('D')) return []; if (!date || !n) { odd.push(raw.slice(0, 80)); return [] } return [{ date, raw: raw || 'Sans libellé', amount: n }] }); return { lines: finish(l), odd }
}
type Key = 'date' | 'label' | 'more' | 'amount' | 'debit' | 'credit' | 'fee' | 'state' | 'money' | 'solde'
/** Titres de colonnes relevés dans les exports des banques françaises et des banques en ligne ; du plus sûr au moins sûr */
const COL: Record<Key, RegExp[]> = {
  date: [/^(date (d |de l |de )?(operation|op)( (local|euros?))?|dateop|completed date|booking date)$/, /^(date|date (de )?comptabilisation|date comptable|jour|operation date|transaction date|started date)$/, /^date/], label: [/^(libelle|libelle (simplifie|court|operation|de l operation|complet|de l ecriture)|label|description|partner name|payee|nom de la contrepartie|contrepartie|nature de l operation|operation|intitule|beneficiaire|tiers)( \d)?$/, /^(details?|motif|communication)$/],
  more: [/^(details? de l ecriture|libelle (operation|complementaire|interbancaire|detaille|long)|informations? complementaires?|payment reference|memo|commentaire|reference|details? (1|2)|motif)$/], amount: [/^(montant|somme|amount|valeur)( (de l |d |de )?operation)?( (en )?(euros?|eur|ttc|net))?$/, /^(montant total|total amount)( ttc| eur)?$/, /^montant/], debit: [/^(montant )?(au )?(debits?|sorties?|depenses?|paid out|money out)( (en )?(euros?|eur))?$/], credit: [/^(montant )?(au )?(credits?|entrees?|recettes?|paid in|money in)( (en )?(euros?|eur))?$/],
  fee: [/^(fee|frais)( (en )?(euros?|eur))?$/], state: [/^(state|statut|status|etat)$/], money: [/^(devise|currency)$/], solde: [/^(solde|balance|accountbalance|solde (apres|comptable).*)( (en )?(euros?|eur))?$/],
}
const head = (s: string) => fold(s ?? '').replace(/[^a-z0-9]+/g, ' ').trim()
const DEAD = /revert|declin|refus|annul|rejet|pending|en attente|en cours|fail|echou/
type Cols = Partial<Record<Key, number>>
function build(rows: string[][], at: Cols): Statement {
  const odd: string[] = [], val = (r: string[], k: Key) => at[k] === undefined ? '' : (r[at[k]!] ?? '').trim(), num = (r: string[], k: Key) => { const x = val(r, k); return x ? cents(x) : undefined }
  const l = rows.flatMap(r => {
    if (!r.some(x => x?.trim())) return []; const lab = val(r, 'label'), more = val(r, 'more'), raw = [lab, more && !fold(lab).includes(fold(more)) ? fold(more).includes(fold(lab)) && lab ? more : more : ''].filter((x, i, l) => x && !(i === 0 && l[1] && fold(l[1]).includes(fold(x)))).join(' ').replace(/\s+/g, ' '), d = toDate(val(r, 'date'))
    if (DEAD.test(fold(val(r, 'state'))) || /^(ancien |nouveau )?solde\b/i.test(raw)) return []; if (!d) { if (raw && !toDate(raw) && !/^(solde|total)/i.test(raw)) odd.push(raw.slice(0, 80)); return [] }
    const cur = val(r, 'money').toUpperCase(); if (cur && !/^(EUR|EUROS?|€)$/.test(cur)) { odd.push(`${raw.slice(0, 60)} (${cur.slice(0, 3)})`); return [] }
    const cr = num(r, 'credit'), db = num(r, 'debit'), a = num(r, 'amount') ?? (cr ? Math.abs(cr) : db ? -Math.abs(db) : undefined), n = a === undefined ? undefined : a - Math.abs(num(r, 'fee') ?? 0); if (!n) { odd.push((raw || 'Ligne sans montant').slice(0, 80)); return [] } return [{ date: d, raw: raw || 'Sans libellé', amount: n, solde: num(r, 'solde') }] })
  // Le solde d'après la colonne : dernière opération, que le fichier monte ou descende dans le temps
  const last = !l.length ? undefined : l[0].date > l.at(-1)!.date ? l[0] : l[0].date < l.at(-1)!.date ? l.at(-1) : undefined
  return { lines: finish(l), odd, ...(last?.solde !== undefined && { balance: { amount: last.solde, date: last.date } }) }
}
/** Tableau CSV ou Excel. L'en-tête est cherché dans les 25 premières lignes ; sans en-tête, les colonnes sont devinées par leur contenu. */
export function readRows(rows: string[][]): Statement | null {
  for (let h = 0; h < Math.min(25, rows.length); h++) {
    const c = rows[h].map(head), used = new Set<number>(), at: Cols = {}; if (c.filter(Boolean).length < 3) continue
    for (const k of Object.keys(COL) as Key[]) for (const re of COL[k]) { const i = c.findIndex((x, i) => !used.has(i) && re.test(x)); if (i >= 0) { at[k] = i; used.add(i); break } }
    if (at.date === undefined || at.label === undefined && at.more === undefined || at.amount === undefined && (at.debit === undefined || at.credit === undefined)) continue
    const s = build(rows.slice(h + 1), at); if (s.lines.length) return s.balance ? s : { ...s, ...meta(rows.slice(0, h)) }
  }
  // Sans en-tête (LCL, BNP) : une date, un montant à centimes, et le texte le plus long
  const body = rows.filter(r => r.some(x => toDate((x ?? '').trim()))), good = body.length >= Math.max(1, rows.length * .5), wide = Math.max(0, ...body.map(r => r.length)), share = (i: number, f: (x: string) => boolean) => body.filter(r => f((r[i] ?? '').trim())).length / (body.length || 1); if (!good || wide < 3) return null
  const idx = Array.from({ length: wide }, (_, i) => i), date = idx.find(i => share(i, x => !!toDate(x)) > .6), amount = idx.filter(i => i !== date && share(i, x => /^[+-]?[\d \u00a0\u202f.]*[.,]\d{2}\s*€?$/.test(x)) > .6), len = (i: number) => body.reduce((n, r) => n + (/[a-z]{2}/i.test(r[i] ?? '') ? r[i].length : 0), 0), label = idx.filter(i => i !== date && !amount.includes(i)).sort((a, b) => len(b) - len(a))[0]
  if (date === undefined || !amount.length || label === undefined || !len(label)) return null; const signed = amount.find(i => body.some(r => /^-/.test((r[i] ?? '').trim()))) ?? (amount.length === 1 ? amount[0] : undefined); if (signed === undefined) return null
  // La première ligne peut être le résumé du compte : sa date et son solde, sans opération
  const s = build(body.filter(r => r[label]?.trim()), { date, amount: signed, label }); return s.lines.length ? s : null
}
/** « Solde au 30/12/2026 1 234,56 € », écrit au-dessus du tableau */
function meta(rows: string[][]): Pick<Statement, 'balance'> {
  const day = rows.flat().map(x => toDate((x ?? '').trim())).filter((x): x is string => !!x).sort().at(-1); for (const r of rows) { const t = r.join(' ').replace(/\s+/g, ' ').trim(); if (!/^solde/i.test(t)) continue; const d0 = t.match(/\d{2}\/\d{2}\/\d{4}/)?.[0] ?? '', m = t.replace(d0, ' ').match(/(-?\s?\d[\d \u00a0\u202f.]*,\d{2})/), d = toDate(d0) ?? day, n = m && cents(m[1]); if (d && typeof n === 'number') return { balance: { amount: n, date: d } } } return {}
}

/** Postes proposés d'après le libellé, quand rien de semblable n'a déjà été classé */
const CATS: [RegExp, string][] = [[/ovh|o2switch|ionos|gandi|netlify|vercel|hostinger|infomaniak|amazon web|\baws\b|supabase|cloudflare/, 'Hébergement'], [/google|microsoft|adobe|openai|anthropic|deepseek|github|notion|figma|canva|slack|apple/, 'Logiciels'], [/facebook|meta plat|tiktok|google ads|pinterest|linkedin/, 'Publicité'], [/urssaf|cotis|cpam|retraite|pro ?btp|cibtp/, 'Cotisations'], [/dgfip|impot|tresor public|\btva\b|\bcfe\b/, 'Impôts et taxes'], [/frais|commission|cotisation carte|agios|interets/, 'Banque'], [/assur|axa|maif|macif|allianz|smabtp|groupama|mma\b/, 'Assurance'], [/total ?energies|\bshell|\besso|\bbp\b|carbur|station|peage|autoroute|vinci|sanef|sncf|uber|taxi|parking/, 'Déplacements'], [/colissimo|chronopost|la poste|mondial relay|\bdhl|\bups\b|fedex/, 'Livraison'], [/orange|\bsfr\b|bouygues tel|\bfree\b|sosh/, 'Téléphone et Internet'], [/\bedf\b|engie|veolia|suez/, 'Énergie et eau'], [/loyer|\bsci\b|foncia/, 'Loyer'], [/point ?p|leroy|castorama|brico|rexel|cedeo|gedimat|kiloutou|loxam/, 'Matériaux et location'], [/salaire|paie\b/, 'Salaires'], [/restaurant|deliveroo|brasserie|boulang/, 'Repas']]
export const BANK_CATS = CATS.map(c => c[1])
const SKIP = new Set('sas sarl eurl sasu societe france paris client clients vente ventes facture factures abonnement paiement mois acompte situation pour avec'.split(' '))
const words = (s?: string) => [...new Set(fold(s ?? '').split(/[^a-z0-9]+/).filter(w => w.length > 2 && !SKIP.has(w) && !/^\d{1,3}$/.test(w)))]
const plain = (s: string) => fold(s).replace(/[^a-z0-9]/g, '')
const auto = (m: Money) => m.id.startsWith('stripe-')
/** Compare chaque ligne avec Argent. Une facture ou un mouvement ne sert qu'une fois. */
export function reconcile(s: Statement, d: Pick<Data, 'money' | 'projects'>): Match[] {
  const linked = new Map(d.money.flatMap(m => (m.bank ?? []).map(k => [k, m] as const))), used = new Set<string>(), res = new Map<string, Match>(), left = () => s.lines.filter(l => !res.has(l.key)), set = (l: Line, m: Omit<Match, 'line'>) => { res.set(l.key, { line: l, ...m }); if (m.m && m.state !== 'vu') used.add(m.m.id) }
  for (const l of s.lines) { const m = linked.get(l.key); if (m) set(l, { state: 'vu', m }) }
  const side = (l: Line) => l.amount > 0 ? 'income' : 'expense', cost = (l: Line) => Math.abs(l.amount), has = (l: Line, m: Money) => { const t = new Set(words(l.raw)); return words(`${m.who ?? ''} ${m.label}`).some(w => t.has(w)) }, ref = (l: Line, m: Money) => !!m.ref && plain(m.ref).length > 3 && plain(l.raw).includes(plain(m.ref))
  // 1. Factures en attente : le numéro prouve, le nom confirme, le montant seul fait douter
  const bills = d.money.filter(m => m.open), rate = (l: Line, m: Money) => m.kind !== side(l) || used.has(m.id) || l.date < addDays(m.date, -3) ? 0 : m.amount === cost(l) ? 10 + (ref(l, m) ? 20 : 0) + (has(l, m) ? 8 : 0) : ref(l, m) && cost(l) < m.amount ? 5 : 0
  for (const need of [28, 18, 10, 5]) for (const l of left()) { const c = bills.map(m => ({ m, n: rate(l, m) })).filter(x => x.n >= need).sort((a, b) => b.n - a.n || a.m.date.localeCompare(b.m.date)); if (!c.length) continue; const same = c.filter(x => x.n === c[0].n).length > 1, part = c[0].n === 5
    set(l, part ? { state: 'acompte', m: c[0].m, why: 'Paiement partiel : le reste demeure en attente' } : { state: 'facture', m: c[0].m, ...(c[0].n === 10 ? { doubt: true, why: 'Même montant, mais ni le nom ni le numéro ne figurent sur le relevé' } : same ? { doubt: true, why: 'Plusieurs factures identiques : celle-ci est la plus ancienne' } : {}) }) }
  // 2. Mouvements déjà notés à la main, ou prévus par un abonnement
  const done = d.money.filter(m => !m.open && !auto(m)), free = (l: Line, m: Money) => m.kind === side(l) && !used.has(m.id + (m.repeat === 'none' ? '' : l.date.slice(0, 7)))
  for (const strict of [true, false]) for (const l of left()) {
    const c = done.flatMap((m): { m: Money; near: number; state: 'vu' | 'note'; gap: boolean }[] => { if (!free(l, m)) return []; const near = m.repeat === 'none' ? Math.abs(daysBetween(m.date, l.date)) : Math.min(99, ...occurrences(m, addDays(l.date, -9), addDays(l.date, 9)).map(o => Math.abs(daysBetween(o, l.date)))), eq = m.amount === cost(l), name = has(l, m), seen = !!m.bank?.length && m.repeat === 'none'; if (near > (m.repeat === 'none' ? 6 : 9)) return []
      if (seen) return eq && name && near <= 1 ? [{ m, near, state: 'vu' as const, gap: false }] : []; if (eq) return strict && !name ? [] : [{ m, near, state: 'note' as const, gap: false }]; return !strict && name && m.repeat !== 'none' && Math.abs(m.amount - cost(l)) <= m.amount * .3 ? [{ m, near, state: 'note' as const, gap: true }] : [] }).sort((a, b) => +a.gap - +b.gap || a.near - b.near)[0]
    if (c) { set(l, { state: c.state, m: c.m, why: c.gap ? `Prix changé : ${eur(cost(l))} prélevés, ${eur(c.m.amount)} prévus` : !has(l, c.m) ? 'Même montant à quelques jours près, sous un autre nom' : undefined, ...(c.state === 'note' && !c.gap && !has(l, c.m) && { doubt: true }) }); if (c.m.repeat !== 'none') { used.delete(c.m.id); used.add(c.m.id + l.date.slice(0, 7)) } }
  }
  // 3. Ce qui ne doit pas compter : ventes Stripe déjà détaillées, virements entre tes comptes
  const stripe = d.money.some(auto) || d.projects.some(p => p.stripeBook)
  for (const l of left()) { if (l.amount > 0 && /\bstripe\b/i.test(l.raw) && stripe) set(l, { state: 'ecarte', why: 'Versement Stripe : tes ventes sont déjà comptées une par une' }); else if (/vir(ement)?\W+(interne|de compte a compte|vers (livret|epargne)|depuis (livret|epargne))|virement interne|carte a debit differe|reglement carte differe/.test(fold(l.raw))) set(l, { state: 'ecarte', why: 'Virement entre tes comptes' }) }
  for (const l of left()) { const t = left().find(x => x.key !== l.key && x.amount === -l.amount && Math.abs(daysBetween(x.date, l.date)) <= 2 && /\bvir/i.test(x.raw) && /\bvir/i.test(l.raw)); if (t && l.amount > 0) { set(l, { state: 'ecarte', doubt: true, why: 'Aller et retour du même montant' }); set(t, { state: 'ecarte', doubt: true, why: 'Aller et retour du même montant' }) } }
  // 4. Le reste est nouveau, rangé comme la dernière fois
  const past = [...d.money].filter(m => !auto(m)).sort((a, b) => b.date.localeCompare(a.date))
  for (const l of left()) { const w = words(l.label), like = w.length ? past.find(m => m.kind === side(l) && (t => w[0].length > 2 && t.has(w[0]) && (w.length < 2 || w.slice(1, 3).some(x => t.has(x)) || t.size < 3 || words(m.label)[0] === w[0]))(new Set(words(`${m.label} ${m.who ?? ''}`)))) : undefined, cat = like?.cat ?? (l.amount < 0 ? CATS.find(c => c[0].test(fold(l.raw)))?.[1] : undefined); set(l, { state: 'neuf', cat, projectId: d.projects.some(p => p.id === like?.projectId) ? like!.projectId : undefined, who: like?.who, why: like ? `Rangé comme « ${like.label.slice(0, 40)} »` : undefined }) }
  return s.lines.map(l => res.get(l.key)!)
}
const eur = (c: number) => `${(c / 100).toLocaleString('fr-FR', { minimumFractionDigits: 2 })} €`
export type BankOp = { id: string; part: Partial<Money> } | { item: Money }
/** Écritures correspondant aux lignes acceptées */
export function bankOps(l: Match[], newId: () => string, at: string): BankOp[] {
  // Plusieurs lignes peuvent toucher le même mouvement : ses clés et son reste se suivent
  const now = new Map<string, Money>(), cur = (m: Money) => now.get(m.id) ?? m
  return l.flatMap((x): BankOp[] => {
    if (x.state === 'vu' || x.state === 'ecarte') return []; const { line, m } = x
    if (!m || x.state === 'neuf') return [{ item: { id: newId(), label: line.label, kind: line.amount > 0 ? 'income' : 'expense', amount: Math.abs(line.amount), date: line.date, repeat: 'none', projectId: x.projectId || undefined, cat: x.cat || undefined, who: x.who, bank: [line.key], createdAt: at } }]
    const o = cur(m), bank = [...o.bank ?? [], line.key].slice(-60)
    if (x.state === 'note') { const part = { bank }; now.set(m.id, { ...o, ...part }); return [{ id: m.id, part }] }
    if (x.state === 'facture') { const part = { open: undefined, issued: m.issued ?? m.date, date: line.date, bank }; now.set(m.id, { ...o, ...part }); return [{ id: m.id, part }] }
    const paid = Math.abs(line.amount), part = { amount: o.amount - paid }; now.set(m.id, { ...o, ...part }); return [{ id: m.id, part }, { item: { ...m, id: newId(), open: undefined, issued: m.date, date: line.date, amount: paid, label: `${m.label} (partie)`, bank: [line.key], createdAt: at } }]
  })
}
/** Dernière ligne de banque rapprochée, pour savoir si le suivi est à jour */
export const lastBank = (l: Money[]) => l.filter(m => m.bank?.length && m.repeat === 'none').map(m => m.date).sort().at(-1)
