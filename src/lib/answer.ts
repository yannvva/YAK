import type { Act, Data, Project } from '../types.ts'
import { NETS, STATES } from '../types.ts'
import { addDays, addMonths, ago, daysBetween, events, hostOf, monthlyCost, monthRange, occurrences, parse, totals } from './logic.ts'
import { alerts } from './alerts.ts'
import { runAgent } from './agents.ts'
import { billed, chaseText, dueOf, lateDays, openBills, signOf, sumOf } from './invoice.ts'
import { amazonTotals, cover, flags, reorder, unit } from './amazon.ts'
import { accountsOf, behind, gaps } from './social.ts'
import { cash } from './stripe.ts'
import { taxOf } from './export.ts'
import { fold, quickTask } from './quick.ts'
import { redact } from './clean.ts'

/*
 * Réponses calculées sur les données, sans IA. Les chiffres sont exacts et chaque réponse mène à la page d'où ils viennent.
 * Quand une IA est reliée, elle reçoit ces mêmes calculs : elle rédige, elle ne compte pas.
 */
export type Reply = { text: string; acts: Act[]; links: { title: string; page: string }[]; topic: Topic }
export type Topic = 'ajout' | 'du' | 'payer' | 'relance' | 'plan' | 'attention' | 'argent' | 'ventes' | 'amazon' | 'stock' | 'site' | 'code' | 'bugs' | 'taches' | 'dates' | 'contact' | 'acces' | 'reseaux' | 'societe' | 'manque' | 'nouveau' | 'chantier' | 'mails' | 'point' | 'aide' | 'docs' | 'abos'

const eur = (c: number) => (c / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: c % 100 ? 2 : 0 })
const day = (s: string, now: string) => { const n = daysBetween(now, s); return n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : n === -1 ? 'hier' : parse(s.slice(0, 10)).toLocaleDateString('fr-FR', { weekday: n > 0 && n < 7 ? 'long' : undefined, day: 'numeric', month: 'long' }).replace(/(^| )1 /, '$11er ') }
const le = (s: string, now: string) => { const x = day(s, now); return /^(aujourd|demain|hier)/.test(x) ? x : 'le ' + x }
const cap = (s: string) => s.replace(/^./, c => c.toUpperCase())
const pl = (n: number, one: string, many = one + 's') => `${n} ${n > 1 ? many : one}`
const lines = (l: string[], max = 6) => [...l.slice(0, max).map(x => `• ${x}`), ...(l.length > max ? [`• et ${l.length - max} de plus`] : [])].join('\n')

/** Distance limitée à 1 : une lettre en trop, en moins, changée ou deux inversées */
export function close(a: string, b: string): boolean {
  if (a === b) return true
  if (Math.min(a.length, b.length) < 5 || Math.abs(a.length - b.length) > 1) return false
  let i = 0; while (i < a.length && a[i] === b[i]) i++
  const x = a.slice(i), y = b.slice(i)
  return x.slice(1) === y || y.slice(1) === x || x.slice(1) === y.slice(1) || x[0] === y[1] && x[1] === y[0] && x.slice(2) === y.slice(2)
}
/** Mots qui signalent un sujet, sans accent. Un astérisque accepte toutes les fins. Le nombre est le poids. */
const CUES: [Topic, number, string][] = [
  ['ajout', 9, 'ajoute|ajouter|rappelle-moi|rappelle moi|cree une tache|creer une tache|note que je dois|pense a me'],
  ['du', 5, 'me doit|me doivent|on me doit|qui me doit|a encaisser|encaisser|impaye*|pas paye*|pas encore paye*|factures en retard|facture en retard|factures en attente|argent en attente|doit de l argent'], ['du', 2, 'facture*|client*|retard|recevoir'],
  ['payer', 5, 'je dois payer|dois-je payer|dois je payer|je doit payer|je dois regler|a payer|a regler|je dois combien|combien je dois'],
  ['relance', 6, 'relancer|relance*|qui rappeler|qui est en retard'],
  ['plan', 5, 'ma semaine|cette semaine|plan pour|planning|ma journee|aujourd hui|par quoi commenc*|quoi faire|que dois-je faire|que dois je faire|je fais quoi|priorit*|urgent*|urgence*|programme|organise*|demain|semaine prochaine|a faire en premier|en premier'],
  ['attention', 2, 'quel projet|quels projets'], ['attention', 6, 'plus d attention|projet le plus|projets le plus|va mal|vont mal|en difficulte|dois surveiller|classe mes projets|compare mes projets'],
  ['argent', 5, 'gagne*|rapporte*|benefice*|resultat*|chiffre d affaires|chiffre d affaire|depense*|revenu*|perdu*|combien d argent|tresorerie|rentab*|comptable|marge du mois'],
  ['argent', 4, 'argent'], ['ventes', 5, 'vente*|vendu*|stripe|litige*|rembours*|paiement*|panier'],
  ['amazon', 5, 'amazon|fba|asin|reassort*|recommander|recommande|marge*|gain net|boite d achat|offre en vedette'], ['stock', 5, 'stock*|rupture*|reste-t-il|reste t il|en reste'],
  ['site', 5, 'en ligne|en panne|hors ligne|certificat*|https|disponib*|site marche|site fonctionne|sites marchent|sites fonctionnent|temps de reponse|lent|repond*|nom de domaine|domaine*'], ['site', 2, 'site*|marche|fonctionne'],
  ['code', 5, 'push|commit*|github|deploi*|depot*|branche|tests|pull request'], ['bugs', 6, 'bug*|erreur*|plante*|bloquant*'],
  ['taches', 5, 'tache*|a faire|todo|en retard|en attente|j attends'], ['dates', 5, 'echeance*|quand|date limite|calendrier|expire*|renouvel*|rendez-vous|rdv|agenda|prochaine date|kbis'],
  ['contact', 6, 'numero de|telephone|adresse mail de|mail de|coordonnees|contacter|fournisseur*|contacts'], ['acces', 7, 'mot de passe|mots de passe|mdp|identifiant*|cle api|cles api|login|se connecter|connexion|acces|coffre'],
  ['reseaux', 5, 'instagram|tiktok|facebook|youtube|pinterest|linkedin|snapchat|threads|reseaux|reseau|abonnes|publier|publication*|post'],
  ['societe', 6, 'siret|siren|tva|kbis|raison sociale|siege|statuts|dirigeant|numero de societe|societe'], ['manque', 6, 'manque*|completer|incomplet*|a remplir'],
  ['nouveau', 5, 'quoi de neuf|nouveau*|change*|depuis hier|derniers changements|recemment|historique|depuis une semaine'], ['chantier', 6, 'chantier*|avancement|marche public'],
  ['mails', 5, 'mail*|message*|boite'], ['point', 4, 'fais le point|le point sur|resume*|resumer|ou en est|ou en sont|compare|comparer|comparaison|etat de|bilan|situation|comment va|synthese'], ['docs', 6, 'document*|attestation*|contrat*|assurance*|cgv|fichier*'], ['abos', 7, 'abonnement*|abonnements|depenses fixes|charges fixes|par mois en abonnement'], ['aide', 6, 'que sais-tu|que sais tu|tu sais faire|que peux-tu|que peux tu|aide-moi|aide moi|comment ca marche|a quoi tu sers|bonjour|salut|coucou'],
]
const plain = (q: string) => ` ${fold(q).replace(/[’']/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()} `.replace(/ aujourdhui /g, ' aujourd hui ').replace(/ largent /g, ' l argent ').replace(/ me doi /g, ' me doit ').replace(/^ (ki|ki est ce ki) /, ' qui ')
const CUE = CUES.flatMap(([t, n, l]) => l.split('|').map(x => ({ t, n, stem: x.endsWith('*'), c: x.replace('*', '').replace(/-/g, ' ') })))
const WORDS = [...new Set(CUE.flatMap(x => x.c.split(' ')).filter(x => x.length > 4))], KEEP = new Set(['marque', 'marques', 'client', 'clients'])
/** Un mot mal tapé reprend l'orthographe du mot connu le plus proche : « semmaine » devient « semaine » */
const mend = (s: string) => ` ${s.trim().split(' ').map(x => x.length < 5 || KEEP.has(x) || WORDS.some(w => x.startsWith(w)) ? x : WORDS.find(w => close(x, w)) ?? x).join(' ')} `
/** Un moment ne fait pas un sujet : « combien de ventes aujourd'hui » parle de ventes */
const TIME = new Set(['aujourd hui', 'cette semaine', 'semaine prochaine', 'demain', 'en premier', 'a faire en premier']), FIRM: Topic[] = ['argent', 'ventes', 'amazon', 'stock', 'site', 'code', 'bugs', 'reseaux', 'mails', 'chantier', 'du', 'payer', 'relance', 'abos', 'docs']
/** Sujets de la question, du plus net au moins net */
export function topicsOf(q: string): Topic[] {
  const raw = plain(q), s = mend(raw), w = s.trim().split(' '), score = new Map<Topic, number>(); let moment = true
  for (const { t, n, stem, c } of CUE) {
    const multi = c.includes(' '), hit = multi ? s.includes(` ${c}${stem ? '' : ' '}`) : w.some(x => stem ? x.startsWith(c) : x === c)
    if (hit) { score.set(t, (score.get(t) ?? 0) + n + (multi ? 2 : 0)); if (t === 'plan' && !TIME.has(c)) moment = false }
  }
  if (/ qui est (?!urgent|en |bloqu|a )/.test(s)) score.set('contact', (score.get('contact') ?? 0) + 8)
  if (/ marque[rz]? /.test(raw) && /factur|paye/.test(raw)) { score.clear(); score.set('du', 9) }
  const l = [...score].filter(x => x[1] >= 4).sort((a, b) => b[1] - a[1]).map(x => x[0]), firm = l.find(t => FIRM.includes(t))
  if (l[0] === 'plan' && moment && firm) return [firm, ...l.filter(t => t !== firm)]
  return l.length ? l : / combien (de|d) /.test(s) ? ['stock'] : / factur| encaiss| impaye/.test(s) ? ['du'] : []
}
/** Projets nommés dans la question, fautes de frappe comprises */
export function namedProjects(q: string, l: Project[]): Project[] {
  const w = plain(q).trim().split(' '); return l.filter(p => { const h = p.url ? fold(hostOf(p.url)).replace(/^www\./, '').split('.')[0] : ''; if (h.length > 3 && w.includes(h)) return true; const n = fold(p.name).replace(/[^a-z0-9]/g, ''); return n.length > 1 && (w.some(x => x === n || close(x, n)) || w.join('').includes(n) && n.length > 4) })
}
/** Période demandée : mois en cours par défaut */
function period(q: string, now: string): { from: string; to: string; label: string; prev?: [string, string] } {
  const s = plain(q), m = now.slice(0, 7), last = addMonths(m + '-01', -1), name = (x: string) => parse(x).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }), M = ['janvier', 'fevrier', 'mars', 'avril', 'mai', 'juin', 'juillet', 'aout', 'septembre', 'octobre', 'novembre', 'decembre'], k = M.findIndex(x => s.includes(` ${x} `))
  const range = (from: string, to: string, label: string) => ({ from, to, label }), ks = M.map((x, i) => s.includes(` ${x} `) ? i : -1).filter(i => i >= 0), monday = addDays(now, -((parse(now).getDay() + 6) % 7)), exact = s.match(/ (20\d\d) /)?.[1], quarter = `${now.slice(0, 5)}${String(Math.floor((+now.slice(5, 7) - 1) / 3) * 3 + 1).padStart(2, '0')}-01`
  if (/ hier /.test(s)) return range(addDays(now, -1), addDays(now, -1), 'hier')
  if (/aujourd hui/.test(s)) return range(now, now, 'aujourd’hui')
  if (/semaine (derniere|passee|precedente)/.test(s)) return range(addDays(monday, -7), addDays(monday, -1), 'la semaine dernière')
  if (/semaine/.test(s)) return range(monday, now, 'cette semaine')
  if (/trimestre (dernier|passe|precedent)/.test(s)) return range(addMonths(quarter, -3), addDays(quarter, -1), 'au trimestre dernier')
  if (/trimestre/.test(s)) return range(quarter, now, 'ce trimestre')
  if (exact && k < 0) return range(`${exact}-01-01`, exact === now.slice(0, 4) ? now : `${exact}-12-31`, `en ${exact}`)
  if (/annee derniere|an dernier/.test(s)) { const y = +now.slice(0, 4) - 1; return { from: `${y}-01-01`, to: `${y}-12-31`, label: `en ${y}` } }
  if (/annee|cette an|depuis janvier/.test(s)) return { from: now.slice(0, 4) + '-01-01', to: now, label: `depuis janvier ${now.slice(0, 4)}` }
  if (/mois dernier|mois passe|mois precedent/.test(s)) { const [a, b] = monthRange(last.slice(0, 7)); return { from: a, to: b, label: `en ${name(a)}` } }
  if (ks.length > 1) { const a = ks[0], z = ks.at(-1)!; let y = exact ? +exact : +now.slice(0, 4); if (!exact && z + 1 > +now.slice(5, 7)) y--; return range(`${y}-${String(a + 1).padStart(2, '0')}-01`, monthRange(`${y}-${String(z + 1).padStart(2, '0')}`)[1], `de ${name(`${y}-${String(a + 1).padStart(2, '0')}-01`).split(' ')[0]} à ${name(`${y}-${String(z + 1).padStart(2, '0')}-01`)}`) }
  if (k >= 0) { let y = exact ? +exact : +now.slice(0, 4); if (!exact && k + 1 > +now.slice(5, 7)) y--; const [a, b] = monthRange(`${y}-${String(k + 1).padStart(2, '0')}`); return { from: a, to: b, label: `en ${name(a)}` } }
  const [a, b] = monthRange(m), pa = monthRange(last.slice(0, 7)); return { from: a, to: b, label: `en ${name(a)}`, prev: [pa[0], pa[1]] }
}
type Env = { q: string; d: Data; now: string; ps: Project[]; one?: Project; /** plusieurs projets nommés */ many?: boolean; mine<T extends { projectId?: string }>(l: T[]): T[]; name(id?: string): string; to(p: string | undefined, page: string, all: string): string }
type Out = { text: string; acts?: Act[]; links?: [string, string][] }
const act = (type: Act['type'], title: string, project = '', date = '', detail = ''): Act => ({ type, title, project, date, detail })

const DO: Record<Topic, (e: Env) => Out | null> = {
  ajout({ q, d, now, one, name }) {
    const t = quickTask(q.replace(/^.*?(?:rapp?ell?e[- ]moi|ajoute[rz]?|cr[ée]{1,2}[rz]? une t[âa]che|note que je dois|pense [àa] me)\s*(?:une |la )?(?:t[âa]che)?\s*(?:(?:pour|de)\s+|d['’]\s*|:\s*)?/i, ''), d.projects, now), title = t.title.replace(/^(?:de\s+|d['’]\s*)/i, '').replace(/\s+(?:pour|avant|le|à)$/i, '').trim(), p = t.projectId ? name(t.projectId) : one?.name ?? ''
    return title ? { text: `Voici la tâche${t.due ? `, pour ${le(t.due, now)}` : ', sans date'}${p ? `, dans ${p}` : ''}. Ajoute-la d’un clic.`, acts: [act('task', cap(title), p, t.due ?? '')] } : null
  },
  du({ d, now, mine, name, one, to }) {
    const l = mine(openBills(d, 'income')), late = l.filter(m => lateDays(m, now) > 0)
    if (!l.length) return { text: `Aucune facture client en attente${one ? ` dans ${one.name}` : ''}.` }
    return { text: `On te doit ${eur(sumOf(l))}, sur ${pl(l.length, 'facture')}${late.length ? `, dont ${eur(sumOf(late))} en retard` : '. Rien n’est en retard'}.\n${lines([...l].sort((a, b) => lateDays(b, now) - lateDays(a, now)).map(m => `${m.who || m.label} : ${eur(m.amount)}, ${lateDays(m, now) ? `${pl(lateDays(m, now), 'jour')} de retard` : `à payer ${le(dueOf(m), now)}`}${one ? '' : ` (${name(m.projectId)})`}`))}`, acts: late.slice(0, 2).map(m => { const c = chaseText(m, signOf(d, m), now); return { ...act('mail', c.subject, m.projectId ? name(m.projectId) : '', '', c.body.trim()), to: m.who } }), links: [['Factures', to(one?.id, 'argent', 'argent/factures')]] }
  },
  payer({ d, now, mine, name, one, to }) {
    const l = mine(openBills(d, 'expense')); return { text: l.length ? `Tu dois ${eur(sumOf(l))} :\n${lines(l.map(m => `${m.who || m.label} : ${eur(m.amount)}, ${lateDays(m, now) ? `${pl(lateDays(m, now), 'jour')} de retard` : `avant ${le(dueOf(m), now)}`} (${name(m.projectId)})`))}` : 'Aucune facture à payer en attente.', links: [['Factures', to(one?.id, 'argent', 'argent/factures')]] }
  },
  relance({ d, now, mine, name }) {
    const l = mine(openBills(d, 'income')).filter(m => lateDays(m, now) > 0), f = mine(d.follows).filter(x => x.kind === 'suivi' && x.state === 'attente'), due = f.filter(x => x.due && x.due <= now), w = mine(d.tasks).filter(t => !t.done && t.wait !== undefined)
    if (!l.length && !f.length && !w.length) return { text: 'Personne à relancer : aucune facture en retard et aucun échange en attente.' }
    return { text: [l.length && `Factures en retard :\n${lines(l.map(m => `${m.who || m.label} : ${eur(m.amount)}, ${pl(lateDays(m, now), 'jour')} de retard${m.chased ? `, déjà relancé ${le(m.chased, now)}` : ''}`))}`, f.length && `Mails sans réponse :\n${lines(f.map(x => `${x.from || x.mail} : ${x.subject}${due.includes(x) ? ', à relancer maintenant' : x.due ? `, relance prévue ${le(x.due, now)}` : ''}`))}`, w.length && `Tâches qui attendent quelqu’un :\n${lines(w.map(t => `${t.title}${t.wait ? ` : ${t.wait}` : ''}`))}`].filter(Boolean).join('\n\n'), acts: l.slice(0, 2).map(m => { const c = chaseText(m, signOf(d, m), now); return { ...act('mail', c.subject, m.projectId ? name(m.projectId) : '', '', c.body.trim()), to: m.who } }), links: [...(l.length ? [['Factures', 'argent/factures'] as [string, string]] : []), ...(f.length ? [['Mails suivis', 'mail/suivi'] as [string, string]] : [])] }
  },
  plan({ q, d, now, one, name }) {
    const s = plain(q), one0 = /aujourd hui|journee/.test(s) ? 0 : /demain/.test(s) ? 1 : 7, first = runAgent('matin', d, now).filter(f => !one || f.projectId === one.id), ev = events(d, now, addDays(now, one0)).filter(e => (!one || e.projectId === one.id) && e.kind !== 'payment'), late = ev.filter(e => e.date < now), next = ev.filter(e => e.date >= (one0 === 1 ? addDays(now, 1) : now)), days = [...new Set(next.map(e => e.date))]
    if (!first.length && !ev.length) return { text: `Rien d’urgent ni de prévu${one ? ` pour ${one.name}` : ''}. C’est le moment d’avancer sur une tâche sans date.`, links: [['Tâches', 'taches']] }
    return { text: [first.length && `Commence par :\n${lines(first.slice(0, 3).map(f => `${f.title}${one ? '' : ` (${name(f.projectId)})`}. ${f.why}`))}`, late.length > 0 && `En retard :\n${lines(late.map(e => `${e.title}, ${pl(-daysBetween(now, e.date), 'jour')}`), 5)}`, days.length > 0 && days.slice(0, 7).map(x => `${day(x, now).replace(/^./, c => c.toUpperCase())} :\n${lines(next.filter(e => e.date === x).map(e => `${e.title}${one ? '' : ` (${name(e.projectId)})`}`), 4)}`).join('\n')].filter(Boolean).join('\n\n'), links: [['Calendrier', 'calendrier'], ['Tâches', 'taches']] }
  },
  attention({ d, now, name }) {
    const l = d.projects.filter(p => p.status !== 'pause').map(p => { const a = alerts(d, now).filter(x => x.projectId === p.id), u = a.filter(x => x.level === 'urgent'); return { p, a, u, s: u.length * 10 + a.filter(x => x.level === 'soon').length * 3 + a.length } }).sort((a, b) => b.s - a.s); if (!l.length) return null
    const x = l[0]; return { text: x.s ? `${name(x.p.id)} demande le plus d’attention : ${pl(x.u.length, 'urgence')}${x.a.length > x.u.length ? ` et ${pl(x.a.length - x.u.length, 'autre alerte', 'autres alertes')}` : ''}.\n${lines(x.a.map(a => a.text), 4)}\n\nEnsuite :\n${lines(l.slice(1).map(y => `${y.p.name} : ${y.u.length ? pl(y.u.length, 'urgence') : 'aucune urgence'}${y.a[0] ? `, d’abord « ${y.a[0].text} »` : ''}`))}` : 'Aucun projet n’a d’alerte.', links: l.slice(0, 3).map(y => [y.p.name, `projet/${y.p.id}`]) }
  },
  argent({ q, d, now, one, ps, many }) {
    const r = period(q, now), sum = (a: string, b: string) => one ? totals(d.money, a, b, one.id) : many ? ps.map(p => totals(d.money, a, b, p.id)).reduce((x, y) => ({ income: x.income + y.income, expense: x.expense + y.expense, net: x.net + y.net })) : totals(d.money, a, b), t = sum(r.from, r.to), b = r.prev && sum(r.prev[0], r.prev[1]), link: [string, string][] = [['Argent', one ? `projet/${one.id}/argent` : 'argent']]
    const by = one ? [] : (many ? ps : d.projects).map(p => ({ n: p.name, t: totals(d.money, r.from, r.to, p.id) })), left = one || many ? 0 : t.net - by.reduce((n, x) => n + x.t.net, 0), rows = [...by.filter(x => x.t.income || x.t.expense).sort((a, c) => c.t.net - a.t.net).map(x => `${x.n} : ${eur(x.t.net)}`), ...(left ? [`Sans projet : ${eur(left)}`] : [])]
    const who = one ? `${one.name}, ` : many ? `${ps.map(p => p.name).join(' et ')}, ` : '', bills = openBills(d, 'income').filter(m => one ? m.projectId === one.id : !many || ps.some(p => p.id === m.projectId))
    if (!t.income && !t.expense) return { text: `Aucun mouvement enregistré ${r.label}${one ? ` pour ${one.name}` : ''}.`, links: link }
    return { text: `${cap(`${who}${r.label}`)} : ${eur(t.income)} de revenus, ${eur(t.expense)} de dépenses, soit un résultat de ${eur(t.net)}.${b && (b.income || b.expense) ? ` Le mois d’avant, le résultat était de ${eur(b.net)}.` : ''}${rows.length > 1 ? `\n${lines(rows, 9)}` : ''}${bills.length ? `\nEn plus, ${eur(sumOf(bills))} de factures attendent d’être payées.` : ''}`, links: link }
  },
  abos({ d, now, mine, name, one }) {
    const l = mine(d.money).filter(m => m.kind === 'expense' && m.repeat !== 'none' && !m.open && !(m.end && m.end < now)).sort((a, b) => b.amount - a.amount), each = { monthly: 'par mois', quarterly: 'par trimestre', yearly: 'par an', none: '' }
    return { text: l.length ? `${pl(l.length, 'abonnement')}, ${eur(Math.round(monthlyCost(l, now)))} par mois en moyenne :\n${lines(l.map(m => { const n = occurrences(m, now, addDays(now, 400))[0]; return `${m.label}${one ? '' : ` (${name(m.projectId)})`} : ${eur(m.amount)} ${each[m.repeat]}${n ? `, prochain paiement ${le(n, now)}` : ''}` }), 9)}` : 'Aucun abonnement enregistré.', links: [['Argent', one ? `projet/${one.id}/argent` : 'argent/tout']] }
  },
  docs({ q, d, now, mine, name, one, to }) {
    const l = mine(d.docs), w = plain(q).trim().split(' ').filter(x => x.length > 3 && !/^(document|fichier|tous|mes|quels|quel|dans|pour)/.test(x)), hit = l.filter(x => { const t = fold(`${x.title} ${x.category}`).split(/[^a-z0-9]+/); return w.some(a => t.some(b => b.length > 2 && (a === b || b.length > 4 && a.slice(0, 5) === b.slice(0, 5)))) }), s = hit.length ? hit : l
    if (!l.length) return { text: `Aucun document rangé${one ? ` dans ${one.name}` : ''}.`, links: [['Documents', to(one?.id, 'fichiers', 'documents')]] }
    return { text: `${hit.length ? '' : 'Documents rangés :\n'}${lines(s.map(x => `${x.title}${one ? '' : ` (${name(x.projectId)})`}, dossier ${x.category}${x.expires ? x.expires < now ? `, expiré depuis ${pl(daysBetween(x.expires, now), 'jour')}` : `, valable jusqu’au ${parse(x.expires).toLocaleDateString('fr-FR')}` : ''}`), 8)}`, links: [['Documents', to(one?.id, 'fichiers', 'documents')]] }
  },
  ventes(e) {
    const { d, ps } = e, az = ps.flatMap(p => { const o = d.items.filter(i => i.type === 'offre' && i.projectId === p.id); return o.length ? [{ p, t: amazonTotals(o) }] : [] })
    const l = ps.flatMap(p => { const s = d.sync.find(x => x.id === 'st-' + p.id)?.sales; return s ? [{ p, s }] : [] }); if (!l.length) return az.length ? DO.amazon(e) : { text: 'Aucune vente lue : relie Stripe dans la page Ventes d’un projet.', links: ps[0] ? [['Ventes', `projet/${ps[0].id}/ventes`]] : [] }
    if (/aujourd hui/.test(plain(e.q))) return { text: l.map(({ p, s }) => `${p.name} : ${cash(s.today, s.currency)} encaissés aujourd’hui sur Stripe.`).join('\n') + (az.length ? '\nAmazon ne donne que le total sur 30 jours.' : ''), links: l.map(({ p }) => [`Ventes de ${p.name}`, `projet/${p.id}/ventes`]) }
    return { text: l.map(({ p, s }) => `${p.name} : ${cash(s.d30, s.currency)} en 30 jours, ${pl(s.n30, 'paiement')}${s.prev30 > 0 && !s.partial ? `, contre ${cash(s.prev30, s.currency)} les 30 jours d’avant` : ''}.${s.disputes.length ? ` ${pl(s.disputes.length, 'litige')} à traiter.` : ''}${s.failed30 ? ` ${pl(s.failed30, 'paiement échoué', 'paiements échoués')}.` : ''}`).concat(az.map(x => `${x.p.name}, sur Amazon : ${eur(x.t.sales)} en 30 jours, ${pl(x.t.units, 'unité')}.`)).join('\n'), links: l.map(({ p }) => [`Ventes de ${p.name}`, `projet/${p.id}/ventes`]) }
  },
  amazon({ d, mine, name, to, one }) {
    const l = mine(d.items).filter(i => i.type === 'offre'); if (!l.length) return null; const t = amazonTotals(l), f = l.flatMap(i => flags(i, d.items).map(x => ({ ...x, i }))).filter(x => x.level !== 'info'), buy = l.map(i => ({ i, n: reorder(i, d.items) })).filter(x => (x.n ?? 0) > 0), low = l.filter(i => unit(i)?.known).sort((a, b) => unit(a)!.net - unit(b)!.net)
    return { text: `Amazon, 30 jours : ${eur(t.sales)} de ventes, ${eur(t.profit)} de gain net estimé, ${eur(t.stock)} de stock au prix d’achat.${buy.length ? `\n\nÀ recommander :\n${lines(buy.map(x => `${x.n} ${x.i.title}`))}` : ''}${low.length > 1 ? `\n\nGain net le plus faible : ${low.slice(0, 2).map(i => `${i.title}, ${eur(unit(i)!.net)} par unité`).join(' ; ')}.` : ''}${f.length ? `\n\nÀ surveiller :\n${lines(f.map(x => x.text), 4)}` : ''}`, acts: buy.slice(0, 3).map(x => act('task', `Commander ${x.n} ${x.i.title}`, name(x.i.projectId))), links: [['Produits Amazon', to(one?.id ?? l[0].projectId, 'amazon', '')]] }
  },
  stock({ q, d, mine, name }) {
    const l = mine(d.items).filter(i => (i.type === 'offre' || i.type === 'produit') && i.stock !== undefined); if (!l.length) return null
    const w = plain(q).trim().split(' ').filter(x => x.length > 3 && !/^(stock|stocks|combien|reste|rupture|produit|produits|encore|quel|quels|dans|pour)/.test(x)), hit = w.length ? l.filter(i => { const t = fold(i.title).split(/[^a-z0-9]+/); return w.some(x => t.some(y => y === x || y.slice(0, 5) === x.slice(0, 5) || close(x, y))) }) : []
    const say = (i: typeof l[number]) => { const c = i.type === 'offre' ? cover(i).days : null; return `${i.title} : ${i.stock}${i.way ? `, ${i.way} en route` : ''}${c !== null && Number.isFinite(c) ? `, soit ${pl(Math.round(c), 'jour')} de vente` : ''}` }
    const show = hit.length ? hit : [...l].sort((a, b) => a.stock! - b.stock!), page = show[0].type === 'offre' ? 'amazon' : 'produits'
    return { text: `${hit.length ? '' : 'Stocks, du plus bas au plus haut :\n'}${lines(show.map(say), 8)}`, links: [[page === 'amazon' ? 'Produits Amazon' : 'Produits', `projet/${show[0].projectId}/${page}`]], acts: show.filter(i => i.type === 'offre' && (reorder(i, d.items) ?? 0) > 0 && hit.length).map(i => act('task', `Commander ${reorder(i, d.items)} ${i.title}`, name(i.projectId))) }
  },
  site({ q, d, ps, now, one }) {
    const ask = plain(q), full = (x: string) => parse(x.slice(0, 10)).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
    if (/ domaine/.test(ask) || / certificat/.test(ask)) { const k = / domaine/.test(ask) ? 'domainExpires' : 'sslExpires', w = k === 'domainExpires' ? 'domaine' : 'certificat'; return { text: ps.filter(p => p.url && p.status !== 'pause').map(p => { const x = d.checks.find(c => c.id === p.id)?.[k]; return `${p.name} : ${x ? `${w} jusqu’au ${full(x)}` : `date du ${w} pas encore lue`}.` }).join('\n') || 'Aucune adresse de site enregistrée ici.', links: [['Surveillance', one ? `projet/${one.id}/site` : 'surveillance']] } }
    const l = ps.filter(p => p.url && p.status !== 'pause'); if (!l.length) return { text: 'Aucune adresse de site enregistrée ici.' }
    return { text: l.map(p => { const c = d.checks.find(x => x.id === p.id); if (!c) return `${p.name} : pas encore testé.`; const bad = c.pages?.filter(x => !x.ok) ?? []; return `${p.name} : ${c.ok ? `en ligne${c.ms ? `, réponse en ${c.ms} ms` : ''}` : `en panne${c.error ? `, ${c.error}` : ''}`}, testé ${ago(c.checkedAt)}.${bad.length ? ` À vérifier : ${bad.map(x => `${x.url.replace(/^https?:\/\/[^/]+/, '') || '/'}${x.why ? ` (${x.why})` : ''}`).join(', ')}.` : ''}${c.sslExpires && daysBetween(now, c.sslExpires.slice(0, 10)) < 60 ? ` Certificat jusqu’au ${day(c.sslExpires, now)}.` : ''}${c.domainExpires && daysBetween(now, c.domainExpires.slice(0, 10)) < 60 ? ` Domaine à renouveler avant ${le(c.domainExpires, now)}.` : ''}` }).join('\n'), links: [['Surveillance', one ? `projet/${one.id}/site` : 'surveillance']] }
  },
  code({ d, ps }) {
    const l = ps.flatMap(p => { const g = d.sync.find(x => x.id === 'gh-' + p.id)?.github; return g ? [{ p, g }] : [] }).sort((a, b) => b.g.pushedAt.localeCompare(a.g.pushedAt)); if (!l.length) return { text: 'Aucun dépôt GitHub lu pour l’instant.', links: [['GitHub', 'github']] }
    return { text: l.map(({ p, g }) => `${p.name} : dernier push ${ago(g.pushedAt)}${g.commits[0] ? `, « ${g.commits[0].msg} »` : ''}. ${g.run ? g.run.status !== 'completed' ? 'Tests en cours.' : g.run.result === 'success' ? 'Tests réussis.' : g.run.result === 'failure' ? `Tests en échec sur ${g.run.branch}.` : '' : 'Pas de tests.'}${g.pulls?.length ? ` ${pl(g.pulls.length, 'demande')} à relire.` : ''}${g.issues?.length ? ` ${pl(g.issues.length, 'problème signalé', 'problèmes signalés')}.` : ''}`).join('\n'), links: l.map(({ p }) => [`Code de ${p.name}`, `projet/${p.id}/code`]) }
  },
  bugs({ d, mine, name, one }) {
    const r = { haut: 0, moyen: 1, bas: 2 }, l = mine(d.items).filter(i => i.type === 'bug' && i.state !== 'corrige').sort((a, b) => r[a.level ?? 'moyen'] - r[b.level ?? 'moyen']); return { text: l.length ? `${pl(l.length, 'bug')} à corriger, le plus grave d’abord :\n${lines(l.map(i => `${i.title}${one ? '' : ` (${name(i.projectId)})`}, ${i.level === 'haut' ? 'bloquant' : i.level === 'bas' ? 'mineur' : 'gênant'}, ${STATES.bug[i.state].toLowerCase()}`))}` : 'Aucun bug ouvert.', links: [...new Set(l.map(i => i.projectId))].slice(0, 3).map(id => [`Bugs de ${name(id)}`, `projet/${id}/bugs`]) }
  },
  taches({ d, now, mine, name, one, to }) {
    const l = mine(d.tasks).filter(t => !t.done), late = l.filter(t => t.due && t.due < now), w = l.filter(t => t.wait !== undefined), next = l.filter(t => t.due && t.due >= now).sort((a, b) => a.due!.localeCompare(b.due!)), free = l.filter(t => !t.due && t.wait === undefined).sort((a, b) => +!!b.high - +!!a.high), P = (id?: string) => one ? '' : ` (${name(id)})`
    return { text: l.length ? [`${pl(l.length, 'tâche ouverte', 'tâches ouvertes')}${late.length ? `, dont ${late.length} en retard` : ', aucune en retard'}.`, late.length > 0 && `En retard :\n${lines(late.map(t => `${t.title}${P(t.projectId)}, ${day(t.due!, now)}`))}`, next.length > 0 && `À venir :\n${lines(next.map(t => `${t.title}${P(t.projectId)}, ${day(t.due!, now)}`), 5)}`, w.length > 0 && `En attente :\n${lines(w.map(t => `${t.title}${t.wait ? ` : ${t.wait}` : ''}`), 4)}`, free.length > 0 && `Sans date :\n${lines(free.map(t => `${t.title}${t.high ? ', prioritaire' : ''}`), 4)}`].filter(Boolean).join('\n\n') : 'Aucune tâche ouverte.', links: [['Tâches', to(one?.id, 'taches', 'taches')]] }
  },
  dates({ q, d, now, one, name, to }) {
    const all = events(d, now, addDays(now, 120)).filter(e => (!one || e.projectId === one.id) && e.kind !== 'payment' && !e.later), w = plain(q).trim().split(' ').filter(x => x.length > 3 && !/^(quand|echeance|date|limite|calendrier|prochain|prochaine|expire|dois|faut|faire|renouv)/.test(x)), hit = all.filter(e => { const t = fold(e.title).split(/[^a-z0-9]+/); return w.some(x => t.some(y => y === x || y.length > 4 && y.slice(0, 5) === x.slice(0, 5))) }), l = hit.length ? hit : all
    return { text: l.length ? `${hit.length ? '' : 'Prochaines dates :\n'}${lines(l.map(e => `${e.title}${one ? '' : ` (${name(e.projectId)})`} : ${e.date < now ? `${pl(-daysBetween(now, e.date), 'jour')} de retard` : day(e.date, now)}`), 8)}` : 'Aucune date prévue dans les quatre prochains mois.', links: [['Calendrier', to(one?.id, 'calendrier', 'calendrier')]] }
  },
  contact({ q, d, mine, name, one, to }) {
    const l = mine(d.contacts), w = plain(q).trim().split(' ').filter(x => x.length > 2), hit = l.filter(c => fold(`${c.name} ${c.role ?? ''}`).split(/[^a-z0-9]+/).some(t => t.length > 2 && w.some(x => x === t || close(x, t) || t.length > 4 && x.slice(0, 5) === t.slice(0, 5)))), s = hit.length ? hit : l
    return { text: s.length ? `${lines(s.map(c => `${c.name}${c.role ? `, ${c.role.toLowerCase()}` : ''} (${name(c.projectId)})`))}\nLe téléphone et l’e-mail sont dans la fiche, pour ne jamais les mettre dans une conversation.` : 'Aucun contact ne correspond.', links: [['Contacts', to(one?.id, 'contacts', 'contacts')]] }
  },
  acces({ q, d, mine, one, to }) {
    const w = plain(q).trim().split(' ').filter(x => x.length > 2 && !/^(mot|mots|passe|mdp|identifiant|acces|connexion|connecter|login|mon|mes|les|des|quel|est|pour)/.test(x)), l = mine(d.secrets).filter(s => !s.id.startsWith('cx-')), hit = l.filter(s => { const t = fold(`${s.label} ${s.net ? NETS[s.net]?.[0] : ''} ${s.handle ?? ''}`); return w.some(x => t.includes(x)) }), s = hit.length ? hit : l
    return { text: `${s.length ? `Dans ton coffre :\n${lines(s.map(x => x.label))}\n` : 'Aucun accès enregistré ici. '}Je ne lis jamais tes mots de passe : ouvre le coffre pour les copier.`, links: [['Accès et clés', to(one?.id, 'acces', 'coffre')], ['Réseaux sociaux', to(one?.id, 'reseaux', 'reseaux')]] }
  },
  reseaux({ d, now, one, ps, mine }) {
    const l = accountsOf(d, one?.id).filter(a => one || ps.some(p => p.id === a.projectId)), fans = l.reduce((n, a) => n + (a.item?.fans ?? 0), 0), posts = mine(d.items).filter(i => i.type === 'post' && i.state !== 'publie' && i.start).sort((a, b) => a.start!.localeCompare(b.start!)); if (!l.length) return { text: 'Aucun compte social enregistré.', links: [['Réseaux sociaux', one ? `projet/${one.id}/reseaux` : 'reseaux']] }
    return { text: `${pl(l.length, 'compte')}${fans ? `, ${fans.toLocaleString('fr-FR')} abonnés au total` : ''}.\n${lines(l.map(a => { const g = gaps(a, now)[0], b = behind(a.item, now); return `${NETS[a.net]?.[0]}${one ? '' : ` de ${ps.find(p => p.id === a.projectId)?.name ?? 'sans projet'}`} : ${a.item?.fans !== undefined ? `${a.item.fans.toLocaleString('fr-FR')} abonnés` : 'abonnés non notés'}${b !== null && b > 0 ? `, rien publié depuis ${daysBetween(a.item!.last!, now)} jours` : g ? `, ${g.toLowerCase()}` : ''}` }), 8)}${posts.length ? `\n\nÀ publier :\n${lines(posts.map(i => `${i.title}, ${day(i.start!, now)}`), 4)}` : ''}`, links: [['Réseaux sociaux', one ? `projet/${one.id}/reseaux` : 'reseaux']] }
  },
  societe({ q, d, now, one }) {
    const own = one ? d.companies.filter(c => c.id === one.companyId) : d.companies, w = plain(q).trim().split(' ').filter(x => x.length > 2 && !['siret', 'siren', 'tva', 'societe', 'kbis', 'numero'].includes(x)), hit = own.filter(c => fold(c.name).split(/[^a-z0-9]+/).some(t => t.length > 2 && w.some(x => x === t || close(x, t)))), l = hit.length ? hit : own; return { text: l.length ? l.map(c => [`${c.name}${c.legal ? `, ${c.legal}` : ''}`, c.siren && `SIREN ${c.siren}`, c.siret && `SIRET ${c.siret}`, c.tva && `TVA ${c.tva}`, c.address, c.kbisDate ? `Kbis du ${day(c.kbisDate, now)}, valable jusqu’au ${day(addMonths(c.kbisDate, 3), now)}` : 'Kbis non enregistré'].filter(Boolean).join('\n')).join('\n\n') : `Aucune société reliée${one ? ` à ${one.name}` : ''}.`, links: [['Sociétés', one ? `projet/${one.id}/societe` : 'societes']] }
  },
  manque({ d, now, ps }) {
    const l = ps.map(p => ({ p, m: alerts(d, now).find(a => a.key === 'mi' + p.id), s: p.seen?.missing ?? [] })).filter(x => x.m || x.s.length); return { text: l.length ? l.map(x => `${x.p.name} : ${x.m ? x.m.text.replace('Dossier à compléter : ', '') + ' à compléter dans le dossier' : 'dossier complet'}.${x.s.length ? `\nSur le site :\n${lines(x.s)}` : ''}`).join('\n\n') : 'Tous les dossiers sont complets.', links: l.slice(0, 4).map(x => [x.p.name, `projet/${x.p.id}`]) }
  },
  nouveau({ d, now, ps, name, one }) {
    const since = addDays(now, -7), l = [...d.journal.filter(j => ps.some(p => p.id === j.projectId)).map(j => ({ at: j.at, t: j.text, p: j.projectId })), ...ps.flatMap(p => (d.sync.find(x => x.id === 'gh-' + p.id)?.github?.commits ?? []).map(c => ({ at: c.at, t: `Commit : ${c.msg}`, p: p.id })))].filter(x => x.at.slice(0, 10) >= since).sort((a, b) => b.at.localeCompare(a.at))
    return { text: l.length ? `Depuis une semaine :\n${lines(l.map(x => `${ago(x.at)}, ${one ? '' : `${name(x.p)}, `}${x.t}`), 8)}` : 'Rien de nouveau depuis une semaine.', links: [['Historique', one ? `projet/${one.id}/journal` : 'historique']] }
  },
  chantier({ d, now, mine, one, to }) {
    const l = mine(d.items).filter(i => i.type === 'chantier'); return l.length ? { text: lines(l.map(i => `${i.title} : ${STATES.chantier[i.state].toLowerCase()}${i.progress !== undefined ? `, ${i.progress} %` : ''}${i.amount ? `, ${eur(i.amount)} HT` : ''}${(b => b.count ? `, facturé ${eur(b.total)} TTC dont ${eur(b.paid)} encaissés` : '')(billed(d, i.id))}${i.end && i.state !== 'clos' ? `, fin ${le(i.end, now)}` : ''}`)), links: [['Chantiers', to(one?.id ?? l[0].projectId, 'chantiers', '')]] } : null
  },
  mails({ d, now, mine }) {
    const f = mine(d.follows).filter(x => x.kind === 'suivi' && x.state !== 'fait'), s = d.sync.filter(x => x.mail), un = s.reduce((n, x) => n + x.mail!.unread, 0), top = s.reduce((n, x) => n + (x.mail!.top ?? 0), 0); return { text: `${s.length ? `${pl(un, 'mail non lu', 'mails non lus')}${top ? `, dont ${top} à traiter` : ''}.` : 'Ouvre la page Mail pour relever tes boîtes.'}${f.length ? `\nÉchanges suivis :\n${lines(f.map(x => `${x.from || x.mail} : ${x.subject}${x.due ? `, ${day(x.due, now)}` : ''}`))}` : ''}`, links: [['Mail', 'mail'], ...(f.length ? [['Suivi', 'mail/suivi'] as [string, string]] : [])] }
  },
  point(e) {
    if (!e.one && e.many) { const l = e.ps.slice(0, 4).map(one => DO.point({ ...e, one, ps: [one], many: false })!); return { text: l.map(x => x.text).join('\n\n'), links: l.flatMap(x => x.links ?? []) } }
    if (!e.one) return DO.attention(e)
    const { d, now, one } = e, a = alerts(d, now).filter(x => x.projectId === one.id && x.level !== 'info'), [from, to] = monthRange(now.slice(0, 7)), t = totals(d.money, from, to, one.id), c = d.checks.find(x => x.id === one.id), g = d.sync.find(x => x.id === 'gh-' + one.id)?.github, s = d.sync.find(x => x.id === 'st-' + one.id)?.sales, off = d.items.filter(i => i.type === 'offre' && i.projectId === one.id), n = d.tasks.filter(x => x.projectId === one.id && !x.done).length
    return { text: [`${one.name} : ${a.length ? pl(a.length, 'point à traiter', 'points à traiter') : 'rien d’urgent'}.`, a.length > 0 && lines(a.map(x => `${x.text}${x.date ? `, ${day(x.date, now)}` : ''}`), 5), lines([c && `Site ${c.ok ? 'en ligne' : 'en panne'}`, (t.income || t.expense) && `Ce mois-ci : ${eur(t.income)} de revenus, ${eur(t.net)} de résultat`, s && `Stripe, 30 jours : ${cash(s.d30, s.currency)}`, off.length > 0 && `Amazon, 30 jours : ${eur(amazonTotals(off).sales)} de ventes`, g && `Dernier push ${ago(g.pushedAt)}`, `${pl(n, 'tâche ouverte', 'tâches ouvertes')}`].filter(Boolean) as string[], 8)].filter(Boolean).join('\n\n'), links: [[one.name, `projet/${one.id}`]] }
  },
  aide: () => ({ text: 'Demande-moi par exemple :\n• Prépare ma semaine\n• Qui me doit de l’argent ?\n• Quel projet demande le plus d’attention ?\n• Combien j’ai gagné ce mois-ci ?\n• Que dois-je recommander sur Amazon ?\n• Rappelle-moi d’appeler le comptable demain' }),
}
/** Répond d'après les données, ou null si la question n'est pas comprise. pid limite la réponse à un dossier. */
export function reply(q: string, d: Data, now: string, pid?: string): Reply | null {
  // Dans un dossier, nommer un autre projet fait répondre sur celui-là
  const said = namedProjects(q, d.projects), other = pid && said.length === 1 && said[0].id !== pid ? said[0] : undefined; if (other) { const r = reply(q, d, now, other.id); return r && { ...r, text: r.text.includes(other.name) ? r.text : `Pour ${other.name}. ${r.text}` } }
  const p0 = plain(q), own = pid ? d.projects.filter(p => p.id === pid) : d.projects.filter(p => p.status !== 'pause'), named = pid ? [] : said, one = pid ? own[0] : named.length === 1 ? named[0] : undefined, ps = named.length ? named : own, ids = new Set(ps.map(p => p.id))
  const e: Env = { q, d, now, ps, one, many: named.length > 1, mine: x => x.filter(y => named.length || pid ? ids.has(y.projectId ?? '') : !y.projectId || ids.has(y.projectId) || !d.projects.some(p => p.id === y.projectId)), name: id => d.projects.find(p => p.id === id)?.name ?? 'sans projet', to: (p, page, all) => p ? `projet/${p}/${page}` : all }
  const say = (text: string, topic: Topic, links: [string, string][]): Reply => ({ text, acts: [], links: links.map(([title, page]) => ({ title, page })), topic })
  if (/ (partage|partages|partager) | qui (a acces|voit|peut voir|a le droit) /.test(p0) && !/ mot(s)? de passe /.test(p0)) return say('Je ne lis pas la liste des partages. La page Partages montre qui voit chaque dossier, avec quels droits et jusqu’à quand.', 'aide', [['Partages', 'equipe']])
  if (/ tva /.test(p0) && / (dois|doit|devoir|reverser|declarer|payer|combien|collectee|deductible) /.test(p0) && !/numero/.test(p0)) {
    const r = period(q, now), sum = (k: 'income' | 'expense') => e.mine(d.money).filter(m => m.kind === k && !m.open && m.vat).reduce((n, m) => n + taxOf(m) * occurrences(m, r.from, r.to).length, 0), a = sum('income'), b = sum('expense'), none = e.mine(d.money).filter(m => !m.open && m.vat === undefined && occurrences(m, r.from, r.to).length).length
    return say(`TVA ${r.label}, d’après les mouvements payés : ${eur(a)} collectée, ${eur(b)} déductible, soit ${eur(Math.abs(a - b))} ${a >= b ? 'à reverser' : 'de crédit'}.${none ? `\n${pl(none, 'mouvement')} sans taux de TVA, non compté${none > 1 ? 's' : ''}.` : ''}\nÀ faire vérifier par ton comptable.`, 'argent', [['Argent', e.to(one?.id, 'argent', 'argent')]])
  }
  if (/ (reste|encore) .*factur(er|e) /.test(p0) && !/ impaye/.test(p0)) {
    const all = e.mine(d.items).filter(i => i.type === 'chantier' && i.state !== 'etude'), w = p0.trim().split(' ').filter(x => x.length > 3 && !/^(reste|encore|facturer|combien|chantier)/.test(x)), hit = all.filter(i => { const t = fold(i.title).split(/[^a-z0-9]+/); return w.some(x => t.some(y => close(x, y))) }), l = hit.length ? hit : all
    if (l.length) return say(lines(l.map(i => { const b = billed(d, i.id, i.amount); return `${i.title} : ${b.left === undefined ? 'montant du marché non renseigné' : `${eur(b.left)} HT à facturer`}` })), 'chantier', [['Chantiers', `projet/${l[0].projectId}/chantiers`]])
  }
  if (/ (termine|terminee|terminees|termines|fini|finie|finies|finis|fait|faite|faites) /.test(p0) && (/ tache/.test(p0) || / j ai /.test(p0)) && !/ pas |reste/.test(p0) && period(q, now).label) {
    const r = period(q, now), l = e.mine(d.tasks).filter(t => t.done && t.doneAt && t.doneAt.slice(0, 10) >= r.from && t.doneAt.slice(0, 10) <= r.to)
    return say(l.length ? `${pl(l.length, 'tâche terminée', 'tâches terminées')} ${r.label} :\n${lines(l.map(t => `${t.title}${one ? '' : ` (${e.name(t.projectId)})`}`), 10)}` : `Aucune tâche terminée ${r.label}.`, 'taches', [['Tâches', e.to(one?.id, 'taches', 'taches')]])
  }
  const how = p0.match(/ combien (?:de|d) (projet|client|fournisseur|contact|societe)s? /)?.[1]
  if (how) { const c = e.mine(d.contacts), n = how === 'projet' ? d.projects.length : how === 'societe' ? d.companies.length : how === 'contact' ? c.length : c.filter(x => fold(x.role ?? '').includes(how)).length, l = how === 'projet' ? d.projects.map(p => p.name) : how === 'societe' ? d.companies.map(x => x.name) : c.filter(x => how === 'contact' || fold(x.role ?? '').includes(how)).map(x => x.name); return { text: `${pl(n, how === 'societe' ? 'société' : how)}${n ? ` :\n${lines(l, 8)}` : '.'}`, acts: [], links: how === 'projet' ? [{ title: 'Projets', page: 'accueil' }] : how === 'societe' ? [{ title: 'Sociétés', page: 'societes' }] : [{ title: 'Contacts', page: e.to(one?.id, 'contacts', 'contacts') }], topic: how === 'societe' ? 'societe' : how === 'projet' ? 'point' : 'contact' } }
  let l = topicsOf(q); if (!l.length && (one && !pid || named.length > 1)) l = ['point']
  // « Le site marche ? » et « combien de tâches en retard » : le sujet précis passe avant le général
  if (/facture|encaiss|impaye|facutre/.test(p0) && l.includes('taches')) l = ['du', ...l]; if (l[0] === 'point' && (l.includes('argent') || !named[1] && /mois|annee/.test(p0))) l = ['argent', ...l]; if (/redige|ecris|prepare une reponse|prepare un mail/.test(p0) && !l.includes('relance') && !l.includes('du') && !/litige/.test(p0)) return null
  if (/ (j ai |on a |a ete )?encaisse (ce|cette|en|hier|aujourd|le|depuis)| j ai encaisse | factures? payees? (ce|cette|en|le|depuis)/.test(p0) && !/ pas | non /.test(p0)) l = ['argent', ...l]
  if (l.includes('amazon') && (l[0] === 'argent' || l[0] === 'ventes') && / amazon /.test(p0)) l = ['amazon', ...l]
  if (/ repondu? /.test(p0) && /mail|message/.test(p0)) l = ['relance', ...l]
  if (/ (mail|adresse|telephone|numero|tel) (du|de la|de l|de|des) (?!mois)/.test(p0) && d.contacts.length && !/domaine|siren|siret|tva|facture/.test(p0)) l = ['contact', ...l]
  if (l.includes('acces')) l = ['acces', ...l]; if (/^ (ajoute|ajouter|rapp?ell?e|cree|creer) /.test(p0) && l.includes('ajout')) l = ['ajout', ...l]; if (/^ rapp?ell?e moi /.test(p0)) l = ['ajout', ...l]; if (l[0] === 'stock' && l.includes('taches')) l = ['taches', ...l]; if (l[0] === 'reseaux' && l.includes('taches')) l = ['reseaux']
  for (const t of l) { if (pid && t === 'attention') continue; const o = DO[t](e); if (o) return { text: o.text, acts: o.acts ?? [], links: (o.links ?? []).filter(x => x[1]).map(([title, page]) => ({ title, page })), topic: t } }
  return null
}
/** Calculs joints à la question quand une IA est reliée : elle n'a pas à compter elle-même */
export function facts(q: string, d: Data, now: string, pid?: string): string {
  const seen = new Set<string>(), out: string[] = [], base = topicsOf(q).filter(t => t !== 'ajout' && t !== 'aide' && t !== 'contact' && t !== 'acces').slice(0, 2)
  for (const t of base) { const own = d.projects.filter(p => pid ? p.id === pid : p.status !== 'pause'), named = pid ? [] : namedProjects(q, d.projects), one = pid ? own[0] : named.length === 1 ? named[0] : undefined, ps = named.length ? named : own, ids = new Set(ps.map(p => p.id)), o = DO[t]({ q, d, now, ps, one, many: named.length > 1, mine: x => x.filter(y => named.length || pid ? ids.has(y.projectId ?? '') : true), name: id => d.projects.find(p => p.id === id)?.name ?? 'sans projet', to: () => '' }); if (o && !seen.has(o.text)) { seen.add(o.text); out.push(o.text) } }
  return redact(out.join('\n\n')).slice(0, 5000)
}
