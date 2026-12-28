import { num, asinOf } from './amazon.ts'
import { fold } from './quick.ts'
import type { Coll, Data, ItemType, Project } from '../types.ts'
import { STATES } from '../types.ts'

export type Target = 'tasks' | 'deadlines' | 'money' | 'contacts' | 'produit' | 'offre' | 'achat' | 'chantier' | 'fonction' | 'bug'
type Kind = 'text' | 'date' | 'money' | 'int' | 'dec' | 'state' | 'bool'
type Col = { label: string; kind: Kind; re: RegExp; need?: boolean; same?: boolean }
const T = (label: string, kind: Kind, re: RegExp, x: Partial<Col> = {}): Col => ({ label, kind, re, ...x }), NAME = /^(titre|nom|intitule|designation|libelle|description|objet|element|name|title)$/
const DAY = /^(date|echeance|pour le|date limite|due|deadline|date d.?echeance|livraison|fin)$/, NOTE = /^(note|notes|commentaire|commentaires|detail|details|remarque|remarques|observations?)$/, STATE = /^(etat|statut|status|etape|avancement etat)$/
/** Colonnes reconnues pour chaque type d'élément ; same marque ce qui sert à retrouver une fiche existante */
export const TARGETS: Record<Target, { label: string; hint: RegExp; cols: Record<string, Col> }> = {
  tasks: { label: 'Tâches', hint: /tache|todo|action|a faire/, cols: { title: T('À faire', 'text', /^(tache|action|a faire|todo)$|titre|intitule|libelle|description|objet/, { need: true, same: true }), due: T('Pour le', 'date', DAY), high: T('Prioritaire', 'bool', /priorit|urgent/), done: T('Terminée', 'bool', /^(fait|termine|terminee|done|ok|realise)$/), note: T('Détails', 'text', NOTE) } },
  deadlines: { label: 'Échéances', hint: /echeance|planning|calendrier|jalon/, cols: { title: T('Échéance', 'text', /^(echeance|jalon|evenement)$|titre|intitule|libelle|objet/, { need: true, same: true }), date: T('Date', 'date', /date|^le$|jour|limite/, { need: true }), category: T('Type', 'text', /type|categorie/), amount: T('Coût', 'money', /cout|montant|prix/) } },
  money: { label: 'Argent et factures', hint: /facture|depense|recette|compta|releve|tresorerie|budget|^montant|debit|ttc/, cols: { label: T('Libellé', 'text', /libelle|description|objet|designation|intitule|motif/, { need: true, same: true }), amount: T('Montant', 'money', /^montant|montant ttc|total ttc|^ttc$|^total$|somme|amount/), income: T('Revenu', 'money', /^(revenu|recette|credit|encaissement|entree)s?$/), expense: T('Dépense', 'money', /^(depense|debit|decaissement|sortie|charge)s?$/), date: T('Date', 'date', /^date|emission|operation/, { need: true, same: true }), who: T('Client ou fournisseur', 'text', /client|fournisseur|tiers|beneficiaire/), ref: T('Numéro', 'text', /^(n°|no|num|numero|ref|reference|facture|piece)\b/, { same: true }), due: T('À payer avant le', 'date', /echeance|a payer|limite/), open: T('Pas encore payé', 'bool', /impaye|en attente|reste a payer|non regle/) } },
  contacts: { label: 'Contacts', hint: /contact|client|fournisseur|annuaire|equipe/, cols: { name: T('Nom', 'text', /^(nom|contact|raison sociale|societe|entreprise|client|fournisseur|name)|nom complet/, { need: true, same: true }), role: T('Rôle', 'text', /role|fonction|metier|type|qualite|poste/), email: T('E-mail', 'text', /mail|courriel/), phone: T('Téléphone', 'text', /tel|phone|mobile|portable/) } },
  produit: { label: 'Produits', hint: /produit|stock|catalogue|article|inventaire/, cols: { title: T('Produit', 'text', /produit|article|designation|nom|titre|libelle/, { need: true, same: true }), price: T('Prix de vente', 'money', /prix( de vente)?( ttc| ht)?$|^pv|tarif|price/), cost: T('Coût', 'money', /cout|achat|^pa\b|revient|cost/), stock: T('Stock', 'int', /stock|quantite|^qte$|qty/), low: T('Alerte', 'int', /alerte|seuil|minimum/), state: T('État', 'state', STATE), note: T('Détails', 'text', NOTE) } },
  offre: { label: 'Produits Amazon', hint: /amazon|asin|fba|sku/, cols: { title: T('Produit', 'text', /produit|titre|nom|designation|title|product/, { need: true }), asin: T('ASIN', 'text', /asin/, { same: true }), sku: T('SKU', 'text', /sku|reference|ugs/, { same: true }), client: T('Fournisseur', 'text', /fournisseur|supplier/), price: T('Prix de vente TTC', 'money', /prix( de vente)?( ttc)?$|^pv|price/), cost: T('Prix d’achat HT', 'money', /achat|cout|^pa\b|cost/), ship: T('Préparation et envoi', 'money', /preparation|envoi|transport|ship/), fee: T('Frais FBA', 'money', /fba|frais/), rate: T('Commission %', 'dec', /commission|referral/), vat: T('TVA %', 'dec', /tva|vat/), stock: T('Stock', 'int', /stock|disponible|available/), way: T('En route', 'int', /route|transit|inbound/), sold: T('Vendus 30 jours', 'int', /vendu|ventes|units|unites/), lead: T('Délai jours', 'int', /delai|lead/), note: T('Détails', 'text', NOTE) } },
  achat: { label: 'Achats fournisseurs', hint: /achat|commande|approvisionnement/, cols: { title: T('Achat', 'text', /produit|achat|designation|commande|titre|nom/, { need: true, same: true }), asin: T('ASIN', 'text', /asin/), client: T('Fournisseur', 'text', /fournisseur|supplier/), qty: T('Quantité', 'int', /quantite|qte|qty|nombre/), amount: T('Montant HT', 'money', /montant|total|prix|cout/), start: T('Commandé le', 'date', /^date|commande le/, { same: true }), end: T('Arrivée', 'date', /arrivee|livraison|reception|eta/), state: T('Étape', 'state', STATE), note: T('Suivi', 'text', /suivi|colis|tracking|note|commentaire/) } },
  chantier: { label: 'Chantiers', hint: /chantier|marche|affaire|operation|dpgf/, cols: { title: T('Chantier', 'text', /chantier|affaire|operation|marche|titre|nom|objet|designation/, { need: true, same: true }), client: T('Client', 'text', /client|maitre d.ouvrage|moa/), place: T('Lieu', 'text', /lieu|ville|adresse|site/), amount: T('Montant HT', 'money', /montant|prix|marche ht|total/), progress: T('Avancement %', 'int', /avancement|progress|%/), start: T('Début', 'date', /debut|demarrage|start/), end: T('Fin', 'date', /^fin|livraison|reception/), state: T('Étape', 'state', STATE), note: T('Détails', 'text', NOTE) } },
  fonction: { label: 'Feuille de route', hint: /fonction|feature|roadmap|route|backlog/, cols: { title: T('Fonction', 'text', /fonction|feature|titre|nom|description/, { need: true, same: true }), version: T('Version', 'text', /version|release/), state: T('Étape', 'state', STATE), note: T('Détails', 'text', NOTE) } },
  bug: { label: 'Bugs', hint: /bug|anomalie|erreur|incident|ticket/, cols: { title: T('Bug', 'text', /bug|anomalie|erreur|incident|titre|description|probleme/, { need: true, same: true }), state: T('Étape', 'state', STATE), level: T('Gravité', 'text', /gravite|severite|priorite/), version: T('Version', 'text', /version/), body: T('Journal', 'text', /journal|log|trace|stack/), note: T('Comment le reproduire', 'text', /reprod|note|commentaire|detail/) } },
}
export const collOfTarget = (t: Target): Coll => ['tasks', 'deadlines', 'money', 'contacts'].includes(t) ? t as Coll : 'items'
const key = (s: string) => fold(s).replace(/[_*:]+/g, ' ').replace(/\s+/g, ' ').replace(/\(.*?\)/g, '').trim()

/** Cherche la ligne de titres dans les premières lignes : celle qui donne le plus de colonnes reconnues */
export function guess(rows: string[][], sheet = ''): { target: Target; head: number; map: Record<string, number> } | null {
  let best: { target: Target; head: number; map: Record<string, number>; score: number } | null = null
  rows.slice(0, 15).forEach((r, head) => { if (r.filter(Boolean).length < 2) return
    for (const t of Object.keys(TARGETS) as Target[]) {
      const used = new Set<number>(), map: Record<string, number> = {}, h = r.map(key)
      for (const pass of [NAME, null]) for (const [k, c] of Object.entries(TARGETS[t].cols)) { if (k in map) continue; const i = h.findIndex((x, i) => x && !used.has(i) && (pass && !c.need ? false : c.re.test(x))); if (i >= 0) { map[k] = i; used.add(i) } }
      const n = Object.keys(map).length, miss = Object.entries(TARGETS[t].cols).filter(([k, c]) => c.need && !(k in map)).length
      if (n < 2 || miss) continue
      const score = n * 2 + (TARGETS[t].hint.test(key(sheet)) ? 3 : 0) + (h.some(x => TARGETS[t].hint.test(x)) ? 2.5 : 0) - head * .1 - (h.filter(Boolean).length - n) * .3
      if (!best || score > best.score) best = { target: t, head, map, score }
    } })
  return best && { target: (best as { target: Target }).target, head: (best as { head: number }).head, map: (best as { map: Record<string, number> }).map }
}
export function toDate(s: string): string | undefined {
  const t = s.trim(); let m = t.match(/^(\d{4})-(\d{2})-(\d{2})/); let y: number, mo: number, d: number
  if (m) [y, mo, d] = [+m[1], +m[2], +m[3]]; else if ((m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})/))) [d, mo, y] = [+m[1], +m[2], +m[3] < 100 ? 2000 + +m[3] : +m[3]]; else if (/^\d{5}$/.test(t)) return new Date(Date.UTC(1899, 11, 30) + +t * 864e5).toISOString().slice(0, 10); else return
  const x = new Date(Date.UTC(y, mo - 1, d)); return x.getUTCMonth() === mo - 1 && x.getUTCDate() === d ? x.toISOString().slice(0, 10) : undefined
}
export type Change = { row: number; coll: Coll; id?: string; title: string; part: Record<string, unknown>; fresh: boolean; skip?: string; /** même ligne déjà vue : à cocher soi-même */ dup?: boolean; warn?: string }
/** Revenu ou dépense, d'après le titre de la colonne ; undefined : le demander */
export function sensOf(rows: string[][], g: { target: Target; head: number; map: Record<string, number> }): 'income' | 'expense' | undefined { const h = key(rows[g.head]?.[g.map.who] ?? ''); return /fournisseur|beneficiaire|prestataire/.test(h) && !/client/.test(h) ? 'expense' : /client|payeur/.test(h) && !/fournisseur/.test(h) ? 'income' : undefined }
const yes = (s: string) => /^(oui|x|1|vrai|true|ok|fait|termine|terminee|done|yes|✓|✔|haute|urgent|prioritaire)$/.test(fold(s.trim()))
/** Transforme les lignes en fiches nouvelles ou à mettre à jour. Une case vide ne touche jamais une valeur existante. */
export function plan(rows: string[][], g: { target: Target; head: number; map: Record<string, number> }, p: Project, d: Data, now: string, sens?: 'income' | 'expense'): Change[] {
  const { cols } = TARGETS[g.target], coll = collOfTarget(g.target), item = coll === 'items' ? g.target as ItemType : undefined, mine = (d[coll] as any[]).filter(x => x.projectId === p.id && (!item || x.type === item)), seen = new Set<string>(), used = new Set<string>()
  return rows.slice(g.head + 1).flatMap((r, i): Change[] => {
    if (!r.some(x => x?.trim())) return []
    const v: Record<string, any> = {}; let skip: string | undefined, warn: string | undefined
    for (const [k, c] of Object.entries(cols)) {
      const raw = (r[g.map[k]] ?? '').trim(); if (!raw) continue
      if (c.kind === 'text') v[k] = raw.slice(0, k === 'note' || k === 'body' ? 8000 : 300)
      if (c.kind === 'date') { const x = toDate(raw); if (x) v[k] = x; else if (!c.need) warn = `${c.label.toLowerCase()} illisible : ${raw.slice(0, 20)}` }
      if (c.kind === 'money') { const x = num(raw); if (x !== undefined) v[k] = Math.round(x * 100) }
      if (c.kind === 'int' || c.kind === 'dec') { let x = num(raw); if (x !== undefined) { if (k === 'progress' && x > 0 && x <= 1 && !/%/.test(raw)) x *= 100; if (k === 'progress' && x > 100) { warn = 'avancement ramené à 100 %'; x = 100 } if (x >= 0) v[k] = c.kind === 'int' ? Math.round(x) : x } }
      if (c.kind === 'bool') v[k] = yes(raw)
      if (c.kind === 'state' && item) { const f = fold(raw), s = Object.entries(STATES[item]).find(([a, b]) => fold(b) === f || a === f) ?? Object.entries(STATES[item]).find(([, b]) => fold(b).includes(f) || f.includes(fold(b))); if (s) v[k] = s[0] }
    }
    if (v.asin) v.asin = asinOf(v.asin) ?? v.asin
    if (g.target === 'money') { if (v.income) { v.kind = 'income'; v.amount = v.income } else if (v.expense) { v.kind = 'expense'; v.amount = Math.abs(v.expense) } else if (v.amount !== undefined) { v.kind = v.amount < 0 ? 'expense' : sens ?? sensOf(rows, g) ?? 'income'; v.amount = Math.abs(v.amount) } delete v.income; delete v.expense; if (!v.open) { delete v.open; delete v.due } if (v.amount === undefined) skip = 'montant illisible' }
    if (g.target === 'tasks') { if (v.done) v.doneAt = `${now}T12:00:00.000Z`; if (v.high === false) delete v.high }
    if (g.target === 'bug' && v.level) v.level = /bloqu|critique|haute|grave|1/.test(fold(v.level)) ? 'haut' : /basse|mineur|faible|3/.test(fold(v.level)) ? 'bas' : 'moyen'
    const name = Object.keys(cols).find(k => cols[k].need)!, title = String(v[name] ?? ''); if (!title) return []
    if (/^(total|sous-total|sous total)\b/.test(fold(title))) return []
    for (const [k, c] of Object.entries(cols)) if (c.need && v[k] === undefined && !skip) skip = `${c.label.toLowerCase()} manquante ou illisible`
    const strong = ['asin', 'sku', 'ref'].filter(k => v[k] && cols[k]?.same), sameKeys = Object.keys(cols).filter(k => cols[k].same && v[k] && !['asin', 'sku', 'ref'].includes(k)), eq = (a: unknown, b: unknown) => fold(String(a ?? '')) === fold(String(b))
    const old = (g.target === 'offre' && v.sku ? mine.find(x => eq(x.sku, v.sku)) : undefined) ?? (strong.length ? mine.find(x => strong.some(k => x[k] && eq(x[k], v[k]) && (k !== 'asin' || !v.sku || !x.sku))) : undefined) ?? mine.find(x => !used.has(x.id) && (g.target !== 'money' || x.amount === v.amount) && sameKeys.length && sameKeys.every(k => eq(x[k], v[k])))
    const mark = `${title}|${v.asin ?? ''}|${v.sku ?? ''}|${v.ref ?? ''}|${v.date ?? v.start ?? ''}|${v.amount ?? ''}`; const dup = seen.has(mark) && !old; seen.add(mark); if (old) used.add(old.id)
    const part = Object.fromEntries(Object.entries(v).filter(([k, x]) => !old || JSON.stringify(old[k]) !== JSON.stringify(x)))
    return [{ row: g.head + i + 2, coll, id: old?.id, title, part, fresh: !old, ...(dup && { dup }), ...(warn && { warn }), skip: skip ?? (old && !Object.keys(part).length ? 'déjà à jour' : undefined) }]
  })
}
const BASE: Record<Target, object> = { tasks: { done: false }, deadlines: { repeat: 'none', done: false, category: 'Administratif' }, money: { repeat: 'none', kind: 'expense' }, contacts: {}, produit: { state: 'vente' }, offre: { state: 'vente' }, achat: { state: 'commande' }, chantier: { state: 'encours' }, fonction: { state: 'prevu' }, bug: { state: 'ouvert', level: 'moyen' } }
export const blank = (t: Target, p: Project) => ({ ...BASE[t], ...(collOfTarget(t) === 'items' && { type: t }), projectId: p.id })
/** Sans IA : les puces et les lignes « à faire » d'un texte deviennent des propositions de tâches */
export const bullets = (text: string) => [...new Set(text.split('\n').map(l => l.trim()).flatMap(l => { const m = l.match(/^(?:[-•*▪◦]|\d+[.)]|\[ ?\]|☐)\s+(.{4,200})$/); return m && !/^(\[x\]|☑|✓)/i.test(l) ? [m[1].trim()] : [] }))].slice(0, 60)
