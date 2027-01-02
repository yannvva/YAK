import { LANCER, TOUCHE } from './lib/poste'
import { Suspense, Fragment, useEffect, useId, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { later } from './later'
import { Lightbulb, ChevronDown, CircleAlert, CalendarDays, Workflow, ReceiptText, Wrench, AtSign, Bug, Building2, CalendarClock, CircleCheck, CreditCard, Database, FileText, HardHat, Megaphone, PackageSearch, Plug, Server, ShoppingBag, Terminal, Truck, UserRound, ListFilter, Pencil, Plus, Search, Trash2, X, type LucideIcon } from 'lucide-react'
import { newId, useApp } from './ctx'
import { KINDS, ENVS, NETS, REPEAT, STATES, TASK_REPEAT, type Coll, type Data, type ItemType, type Step } from './types'
import { cleanId, companyOfSite, findCompany, isLink, registry, sirenIn, luhn, type Found } from './lib/company'
import { asinOf } from './lib/amazon'
import { autofill, insight, nextRef, suggest } from './lib/fill'
import { fold } from './lib/quick'
import { rubOf } from './lib/team'
import { donePart, statePart } from './lib/tasks'
import { freedBy } from './lib/enchaine'
import { addDays, nextDate, occurrences, frDate, hostOf, parse, parseAmount, safeUrl, daysBetween, today } from './lib/logic'
import { localToken } from './lib/local'
import { readPage } from './lib/web'
import { lastPanel, Select, Suggest } from './select'
import { AppIcon } from './parts'

const E0 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 }), E2 = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 2 })
export const eur = (c: number) => (c % 100 ? E2 : E0).format(c / 100)
export const day = (s: string, long = false) => frDate(parse(s), long ? { weekday: 'long', day: 'numeric', month: 'long' } : { day: 'numeric', month: 'short', ...(s.slice(0, 4) !== today().slice(0, 4) && { year: 'numeric' }) }).replace(/(^| )1 /, '$11er ')
export const when = (s: string) => {
  const n = daysBetween(today(), s)
  return n === 0 ? 'aujourd’hui' : n === 1 ? 'demain' : n === -1 ? 'hier' : n < 0 ? `${-n} jours de retard` : n < 60 ? `dans ${n} jours` : day(s)
}

/** guard : demande avant de perdre une saisie avec Échap ou la croix */
export function Modal({ title, sub, icon: I, onClose, children, wide, guard, filled, danger }: { title: string; sub?: string; icon?: LucideIcon; onClose(): void; children: ReactNode; wide?: boolean; guard?: boolean; danger?: boolean; /** ouvert avec un texte déjà rédigé */ filled?: boolean }) {
  const ref = useRef<HTMLDialogElement>(null), id = useId(), dirty = useRef(!!filled), out = useRef(false), pull = useRef<number | null>(null), [ask, setAsk] = useState(false)
  useEffect(() => {
    const d = ref.current!, back = document.activeElement as HTMLElement | null
    if (!d.open) d.showModal()
    // Le clavier du téléphone ne s'ouvre pas tout seul : la fenêtre se lit d'abord
    const first = matchMedia('(pointer:coarse)').matches ? null : d.querySelector<HTMLElement>('[data-first]') ?? d.querySelector<HTMLElement>('form:not([data-late]) :is(input:not([type=hidden],[type=file],[type=checkbox],[hidden]),textarea),.solo button,footer .btn:last-child')
    ;(first ?? d).focus({ preventScroll: true }); d.scrollTop = 0
    return () => { setTimeout(() => { if (back?.isConnected && !document.querySelector('dialog[open]')) back.focus({ preventScroll: true }) }) }
  }, [])
  const field = useRef<HTMLElement | null>(null), leave = () => { if (guard && dirty.current && !ask) setAsk(true); else onClose() }, stay = () => { setAsk(false); setTimeout(() => (field.current?.isConnected ? field.current : ref.current)?.focus()) }, mine = (e: { target: EventTarget }) => (e.target as HTMLElement).closest?.('dialog') === ref.current, beside = (e: { target: EventTarget; clientX: number; clientY: number }) => { const d = ref.current!, r = d.getBoundingClientRect(); return e.target === d && (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) }
  // Sur téléphone, la fenêtre se tire vers le bas pour se fermer
  const drag = (y: number | null) => { const d = ref.current!, from = pull.current; if (from === null) return; const dy = y === null ? 0 : Math.max(0, y - from); d.style.transition = y === null ? 'transform .22s ease' : 'none'; d.style.transform = dy ? `translateY(${dy}px)` : '' }
  return (
    <dialog ref={ref} tabIndex={-1} className={wide ? 'modal wide' : 'modal'} aria-labelledby={id} onInput={e => { if (mine(e)) dirty.current = true }} onFocus={e => { if ((e.target as HTMLElement).matches('input,textarea,select,.pick')) field.current = e.target as HTMLElement }} onCancel={e => { e.preventDefault(); e.stopPropagation(); leave() }}
      onPointerDown={e => { out.current = beside(e) }} onClick={e => { if (out.current && beside(e) && performance.now() - lastPanel.shut > 280) leave(); out.current = false }}
      onClickCapture={e => { const b = (e.target as HTMLElement).closest?.('footer button'); if (mine(e) && guard && dirty.current && !ask && b?.textContent === 'Annuler') { e.stopPropagation(); e.preventDefault(); setAsk(true) } }}
      onKeyDown={e => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); leave() } if (e.key === 'Enter' && (e.ctrlKey || e.metaKey) && mine(e)) { const f = (e.target as HTMLElement).closest('form') ?? ref.current!.querySelector('form'); if (f) { e.preventDefault(); f.requestSubmit() } } }}>
      <header className={danger ? 'danger' : undefined} onTouchStart={e => { pull.current = innerWidth <= 620 ? e.touches[0].clientY : null }} onTouchMove={e => drag(e.touches[0].clientY)} onTouchEnd={e => { const far = pull.current !== null && e.changedTouches[0].clientY - pull.current > 110; drag(null); pull.current = null; if (far) leave() }}>{I && <span className="sicon"><I size={19} aria-hidden /></span>}<div className="mhead"><h2 id={id}>{title}</h2>{sub && <p>{sub}</p>}</div><IconBtn icon={X} label="Fermer" onClick={leave} /></header>
      {ask && <div className="leave" role="alert"><b>Abandonner ce que tu as saisi ?</b><span className="btns"><button type="button" className="btn ghost sm" autoFocus onClick={stay}>Continuer</button><button type="button" className="btn red sm" onClick={onClose}>Abandonner</button></span></div>}
      {children}
    </dialog>
  )
}
export const IconBtn = ({ icon: I, label, onClick, danger, disabled }: { icon: LucideIcon; label: string; onClick(): void; danger?: boolean; disabled?: boolean }) =>
  <button disabled={disabled} type="button" className={danger ? 'icon danger' : 'icon'} aria-label={label} title={label} onClick={onClick}><I size={18} /></button>

export function Confirm({ title, text, action, onYes, onClose }: { title: string; text: string; action: string; onYes(): void; onClose(): void }) {
  const bin = /^(Tout )?(supprimer|mettre à la corbeille|retirer|abandonner)/i.test(action)
  return <Modal title={title} icon={bin ? Trash2 : CircleAlert} danger={bin} onClose={onClose}><p className="body">{text}</p><footer><button className="btn ghost" onClick={onClose}>Annuler</button><button className="btn red" onClick={() => { onYes(); onClose() }}>{action}</button></footer></Modal>
}
export const Tag = ({ id }: { id?: string }) => {
  const { project, go } = useApp(), p = project(id)
  return p ? <button className="tag" onClick={() => go('projet/' + p.id)}><AppIcon p={p} size={18} />{p.name}</button> : <span className="tag none">Sans projet</span>
}
export const Empty = ({ children, action }: { children: ReactNode; action?: ReactNode }) => <div className="empty"><p>{children}</p>{action}</div>
export const ProjectSelect = ({ id, value, onChange, none = 'Sans projet' }: { id?: string; value: string; onChange(v: string): void; none?: string }) => {
  const { data } = useApp()
  return <Select id={id} aria-label="Projet" value={value} onChange={e => onChange(e.target.value)}><option value="">{none}</option>{[...data.projects].sort((a, b) => a.name.localeCompare(b.name)).map(p => <option key={p.id} value={p.id} data-color={p.color} data-img={p.logo ?? p.icon?.src} data-sub={p.kind && KINDS[p.kind].label}>{p.name}</option>)}</Select>
}

type Field = { key: string; label: string; type?: 'text' | 'date' | 'amount' | 'project' | 'repeat' | 'kind' | 'url' | 'email' | 'tel' | 'list' | 'number' | 'select' | 'note' | 'check' | 'steps' | 'nets' | 'site' | 'time'; /** champ montré seulement si */ show?(v: Record<string, any>): boolean; options?: Record<string, string>; /** nombre à virgule accepté */ dec?: boolean; /** colonne entière */ full?: boolean; /** titre de groupe placé avant ce champ */ group?: string; max?: number; required?: boolean; list?: string[]; hint?: string }
export type FormColl = 'tasks' | 'deadlines' | 'money' | 'docs' | 'contacts' | 'companies' | 'mailboxes' | Exclude<ItemType, 'regle' | 'avis' | 'procedure' | 'objectif' | 'revue' | 'retour'>
const collOf = (f: FormColl): Coll => f in STATES ? 'items' : f as Coll
const PROJ: Field = { key: 'projectId', label: 'Projet', type: 'project' }
export const FORMS: Record<FormColl, { one: string; add: string; does: string; icon: LucideIcon; fields: Field[]; base: object }> = {
  tasks: { icon: CircleCheck, does: 'Une action à faire, avec date, étapes et répétition', one: 'la tâche', add: 'Nouvelle tâche', base: { done: false, repeat: 'none' }, fields: [{ key: 'title', label: 'À faire', required: true, full: true }, PROJ, { key: 'due', group: 'Quand', label: 'Pour le', type: 'date' }, { key: 'repeat', label: 'Répétition', type: 'select', options: TASK_REPEAT }, { key: 'wait', group: 'Suivi', label: 'J’attends', hint: 'Qui ou quoi bloque la tâche. Vide si rien.' }, { key: 'high', label: 'Prioritaire', type: 'check' }, { key: 'steps', label: 'Étapes', type: 'steps' }, { key: 'note', label: 'Détails', type: 'note' }] },
  deadlines: { icon: CalendarClock, does: 'Une date à ne pas rater, avec son coût', one: 'l’échéance', add: 'Nouvelle échéance', base: { done: false, repeat: 'none' }, fields: [{ key: 'title', label: 'Échéance', required: true, full: true }, PROJ, { key: 'date', label: 'Date', type: 'date', required: true }, { key: 'repeat', label: 'Répétition', type: 'repeat' }, { key: 'amount', label: 'Coût en euros', type: 'amount', hint: 'Une fois faite, YAK te propose de noter la dépense' }, { key: 'category', label: 'Type', type: 'list', list: ['Administratif', 'Domaine', 'Assurance', 'Contrat', 'Lancement', 'Impôts'] }] },
  money: { icon: CreditCard, does: 'Revenu, dépense, abonnement ou facture en attente', one: 'le mouvement', add: 'Nouveau mouvement', base: { kind: 'expense', repeat: 'none' }, fields: [{ key: 'kind', label: 'Sens', type: 'kind' }, { key: 'label', label: 'Libellé', required: true }, { key: 'amount', label: 'Montant en euros', type: 'amount', required: true }, { key: 'open', label: 'Pas encore payé', type: 'check', hint: 'Une facture en attente. Elle ne compte pas dans tes chiffres tant qu’elle n’est pas payée.' }, PROJ, { key: 'who', group: 'Facture et TVA', label: 'Client ou fournisseur' }, { key: 'ref', label: 'Numéro de facture' }, { key: 'cat', label: 'Poste', type: 'list', list: ['Matériaux', 'Sous-traitance', 'Salaires', 'Loyer', 'Véhicules', 'Assurance', 'Logiciels', 'Publicité', 'Transport', 'Impôts et taxes', 'Banque', 'Stock', 'Autre'], hint: 'Pour voir où part l’argent' }, { key: 'vat', label: 'TVA en %', type: 'number', dec: true, max: 30, list: ['20', '10', '5.5', '0'], hint: 'Le montant saisi est TTC. Vide si tu ne sais pas.' }, { key: 'site', label: 'Chantier', type: 'site' }, { key: 'date', group: 'Date et paiement', label: 'Date', type: 'date', required: true }, { key: 'due', label: 'À payer avant le', type: 'date', hint: 'Vide : 30 jours après la date', show: v => !!v.open }, { key: 'repeat', label: 'Répétition', type: 'repeat', show: v => !v.open }, { key: 'end', label: 'Arrêté le', type: 'date', hint: 'À remplir quand tu résilies un abonnement', show: v => !v.open && v.repeat !== 'none' }, { key: 'doc', label: 'Lien de la facture', type: 'url' }] },
  docs: { icon: FileText, does: 'Un lien vers un contrat, un devis, un logo', one: 'le document', add: 'Nouveau document', base: {}, fields: [{ key: 'title', label: 'Nom du document', required: true, full: true }, PROJ, { key: 'category', label: 'Dossier', type: 'list', hint: 'Choisis un dossier ou écris un nouveau nom', list: ['Juridique', 'Facture', 'Contrat', 'Assurance', 'Logo et images', 'Kbis'] }, { key: 'expires', label: 'Valable jusqu’au', type: 'date', hint: 'Assurance, attestation : YAK te prévient avant' }, { key: 'url', label: 'Lien', type: 'url', required: true, hint: 'Google Drive, Dropbox, OneDrive…' }] },
  contacts: { icon: UserRound, does: 'Client, fournisseur ou partenaire', one: 'le contact', add: 'Nouveau contact', base: {}, fields: [{ key: 'name', label: 'Nom', required: true }, PROJ, { key: 'role', label: 'Type', type: 'list', list: ['Client', 'Prospect', 'Fournisseur', 'Partenaire', 'Sous-traitant', 'Administration', 'Comptable', 'Banque', 'Équipe'] }, { key: 'email', label: 'E-mail', type: 'email' }, { key: 'phone', label: 'Téléphone', type: 'tel' }, { key: 'org', group: 'Entreprise', label: 'Entreprise' }, { key: 'job', label: 'Fonction' }, { key: 'phone2', label: 'Autre téléphone', type: 'tel' }, { key: 'web', label: 'Site web', type: 'url' }, { key: 'siren', group: 'Facturation', label: 'SIREN' }, { key: 'tva', label: 'N° de TVA' }, { key: 'address', label: 'Adresse', full: true, hint: 'Reprise dans tes devis et factures' }, { key: 'note', label: 'Notes', type: 'note' }] },
  chantier: { icon: HardHat, does: 'Montant, avancement et dates d’un chantier', one: 'le chantier', add: 'Nouveau chantier', base: { type: 'chantier', state: 'etude' }, fields: [{ key: 'title', label: 'Nom du chantier', required: true }, PROJ, { key: 'state', label: 'Étape', type: 'select', options: STATES.chantier }, { key: 'client', label: 'Client' }, { key: 'place', label: 'Lieu' }, { key: 'ref', group: 'Marché', label: 'Numéro de marché' }, { key: 'amount', label: 'Montant du marché en euros HT', type: 'amount' }, { key: 'progress', label: 'Avancement en %', type: 'number', max: 100 }, { key: 'start', group: 'Dates', label: 'Début', type: 'date' }, { key: 'end', label: 'Fin prévue', type: 'date' }, { key: 'url', label: 'Lien du dossier', type: 'url' }, { key: 'note', label: 'Détails', type: 'note' }] },
  produit: { icon: ShoppingBag, does: 'Prix, coût, marge et stock d’un produit', one: 'le produit', add: 'Nouveau produit', base: { type: 'produit', state: 'vente' }, fields: [{ key: 'title', label: 'Nom du produit', required: true }, PROJ, { key: 'state', label: 'État', type: 'select', options: STATES.produit }, { key: 'price', label: 'Prix de vente en euros', type: 'amount' }, { key: 'cost', label: 'Coût en euros', type: 'amount', hint: 'Dans la même base que le prix, HT ou TTC' }, { key: 'stock', label: 'Stock', type: 'number' }, { key: 'low', label: 'M’alerter à partir de', type: 'number' }, { key: 'note', label: 'Détails', type: 'note' }] },
  fonction: { icon: Lightbulb, does: 'Une fonction à développer, avec sa version', one: 'la fonction', add: 'Nouvelle fonction', base: { type: 'fonction', state: 'idee' }, fields: [{ key: 'title', label: 'Fonction', required: true }, PROJ, { key: 'state', label: 'Étape', type: 'select', options: STATES.fonction }, { key: 'version', label: 'Version' }, { key: 'note', label: 'Détails', type: 'note' }] },
  bug: { icon: Bug, does: 'Ce qui casse, comment le reproduire et le journal', one: 'le bug', add: 'Nouveau bug', base: { type: 'bug', state: 'ouvert', level: 'moyen' }, fields: [{ key: 'title', label: 'Ce qui ne marche pas', required: true, full: true }, PROJ, { key: 'level', label: 'Gravité', type: 'select', options: { haut: 'Bloquant', moyen: 'Gênant', bas: 'Mineur' } }, { key: 'state', label: 'Étape', type: 'select', options: STATES.bug }, { key: 'env', label: 'Où', type: 'select', options: ENVS }, { key: 'version', label: 'Version' }, { key: 'url', label: 'Page ou lien GitHub', type: 'url' }, { key: 'note', label: 'Comment le reproduire', type: 'note' }, { key: 'body', label: 'Journal ou message d’erreur', type: 'note', hint: 'Colle ici les lignes utiles, sans mot de passe ni clé' }] },
  offre: { icon: PackageSearch, does: 'Prix, frais FBA, marge nette et réassort', one: 'le produit Amazon', add: 'Nouveau produit Amazon', base: { type: 'offre', state: 'vente' }, fields: [{ key: 'title', label: 'Nom du produit', required: true, full: true }, { key: 'asin', label: 'ASIN', hint: 'Ou colle le lien de la page Amazon' }, { key: 'sku', label: 'Référence vendeur (SKU)' }, PROJ, { key: 'state', label: 'État', type: 'select', options: STATES.offre }, { key: 'brand', label: 'Marque' }, { key: 'market', label: 'Place de marché', type: 'list', list: ['Amazon.fr', 'Amazon.de', 'Amazon.it', 'Amazon.es', 'Amazon.co.uk', 'Amazon.nl', 'Amazon.com.be', 'Amazon.pl', 'Amazon.se', 'Cdiscount', 'eBay', 'Fnac', 'Bol.com', 'ManoMano', 'Rakuten'] }, { key: 'client', label: 'Fournisseur' },  { key: 'lead', label: 'Délai fournisseur en jours', type: 'number', max: 365, hint: '30 si vide' },
    { key: 'price', group: 'Prix et frais, par unité', label: 'Prix de vente TTC', type: 'amount' }, { key: 'vat', label: 'TVA en %', type: 'number', dec: true, max: 30, hint: '20 si vide, 0 en franchise' }, { key: 'cost', label: 'Prix d’achat HT', type: 'amount' }, { key: 'ship', label: 'Préparation et envoi HT', type: 'amount' }, { key: 'rate', label: 'Commission Amazon en %', type: 'number', dec: true, max: 60, hint: '15 si vide' }, { key: 'fee', label: 'Frais d’expédition FBA HT', type: 'amount' },
    { key: 'stock', group: 'Stock et ventes', label: 'Stock chez Amazon', type: 'number' }, { key: 'way', label: 'En route vers Amazon', type: 'number' }, { key: 'sold', label: 'Vendus en 30 jours', type: 'number' }, { key: 'box', label: 'Offre en vedette en %', type: 'number', max: 100 }, { key: 'rank', label: 'Classement des ventes', type: 'number', max: 1e9 }, { key: 'note', label: 'Détails', type: 'note' }] },
  achat: { icon: Truck, does: 'Une commande chez un fournisseur, avec sa date d’arrivée', one: 'l’achat', add: 'Nouvel achat fournisseur', base: { type: 'achat', state: 'commande' }, fields: [{ key: 'asin', label: 'Produit (ASIN)', hint: 'Remplit le nom, le fournisseur et le montant' }, { key: 'qty', label: 'Quantité', type: 'number' }, { key: 'title', label: 'Ce que tu achètes', required: true, full: true }, { key: 'client', label: 'Fournisseur' }, PROJ, { key: 'state', label: 'Étape', type: 'select', options: STATES.achat }, { key: 'amount', label: 'Montant total HT', type: 'amount' }, { key: 'start', label: 'Commandé le', type: 'date' }, { key: 'end', label: 'Arrivée prévue', type: 'date' }, { key: 'note', label: 'Suivi, numéro de colis', type: 'note' }] },
  env: { icon: Server, does: 'Site public, test ou développement', one: 'l’environnement', add: 'Nouvel environnement', base: { type: 'env', state: 'ligne', env: 'prod' }, fields: [{ key: 'title', label: 'Nom', required: true }, PROJ, { key: 'env', label: 'Rôle', type: 'select', options: ENVS }, { key: 'state', label: 'État', type: 'select', options: STATES.env }, { key: 'url', label: 'Adresse', type: 'url' }, { key: 'category', label: 'Hébergeur', type: 'list', list: ['Firebase Hosting', 'Vercel', 'Netlify', 'OVH', 'Cloudflare', 'Hostinger'] }, { key: 'branch', label: 'Branche déployée' }, { key: 'version', label: 'Version en ligne' }, { key: 'note', label: 'Détails', type: 'note' }] },
  base: { icon: Database, does: 'Moteur, région et rythme de sauvegarde', one: 'la base', add: 'Nouvelle base de données', base: { type: 'base', state: 'ligne', env: 'prod' }, fields: [{ key: 'title', label: 'Nom', required: true, hint: 'Les identifiants se rangent dans Accès et clés' }, PROJ, { key: 'engine', label: 'Moteur', type: 'list', list: ['Firestore', 'PostgreSQL', 'MySQL', 'MongoDB', 'Redis', 'SQLite', 'Supabase'] }, { key: 'env', label: 'Environnement', type: 'select', options: ENVS }, { key: 'state', label: 'État', type: 'select', options: STATES.base }, { key: 'place', label: 'Région ou serveur' }, { key: 'url', label: 'Console', type: 'url' }, { key: 'backup', label: 'Dernière sauvegarde', type: 'date' }, { key: 'every', label: 'À sauvegarder tous les (jours)', type: 'number', max: 365, hint: 'Laisse vide si c’est automatique' }, { key: 'note', label: 'Détails', type: 'note' }] },
  reseau: { icon: AtSign, does: 'Compte, identifiants chiffrés, abonnés et rythme', one: 'le compte', add: 'Nouveau compte social', base: { type: 'reseau', state: 'actif' }, fields: [{ key: 'title', label: 'Nom', required: true }, PROJ, { key: 'note', label: 'Détails', type: 'note' }] },
  post: { icon: Megaphone, does: 'Une publication à préparer pour tes réseaux', one: 'la publication', add: 'Nouvelle publication', base: { type: 'post', state: 'idee' }, fields: [{ key: 'title', label: 'Sujet', required: true, full: true }, PROJ, { key: 'state', label: 'Étape', type: 'select', options: STATES.post }, { key: 'start', label: 'À publier le', type: 'date' }, { key: 'nets', label: 'Réseaux', type: 'nets' }, { key: 'body', label: 'Texte', type: 'note' }, { key: 'url', label: 'Lien ou visuel', type: 'url' }] },
  rdv: { icon: CalendarClock, does: 'Une heure, un lieu, une personne. Il va aussi dans ton agenda', one: 'le rendez-vous', add: 'Nouveau rendez-vous', base: { type: 'rdv', state: 'prevu' }, fields: [{ key: 'title', label: 'Objet', required: true, full: true }, { key: 'start', group: 'Quand', label: 'Date', type: 'date', required: true }, { key: 'at', label: 'Heure', type: 'time' }, { key: 'dur', label: 'Durée en minutes', type: 'number', max: 1440, list: ['30', '45', '60', '90', '120'], hint: '60 si vide' }, { key: 'client', group: 'Avec qui et où', label: 'Avec qui' }, { key: 'place', label: 'Lieu ou lien de la visio' }, PROJ, { key: 'state', label: 'État', type: 'select', options: STATES.rdv }, { key: 'note', label: 'À préparer', type: 'note' }] },
  materiel: { icon: Wrench, does: 'Véhicule, outil ou machine, avec garantie et entretien', one: 'le matériel', add: 'Nouveau matériel', base: { type: 'materiel', state: 'service' }, fields: [{ key: 'title', label: 'Nom', required: true }, PROJ, { key: 'category', label: 'Type', type: 'list', list: ['Véhicule', 'Outillage', 'Machine', 'Informatique', 'Location'] }, { key: 'state', label: 'État', type: 'select', options: STATES.materiel }, { key: 'sku', label: 'Numéro de série ou immatriculation' }, { key: 'client', label: 'Qui l’a', hint: 'La personne ou l’équipe qui s’en sert' }, { key: 'place', label: 'Où il se trouve' }, { key: 'amount', label: 'Prix d’achat en euros', type: 'amount' }, { key: 'start', group: 'Dates', label: 'Acheté le', type: 'date' }, { key: 'end', label: 'Garantie jusqu’au', type: 'date' }, { key: 'backup', label: 'Dernier entretien', type: 'date' }, { key: 'every', label: 'Entretien tous les (jours)', type: 'number', max: 3650, list: ['90', '180', '365', '730'], hint: 'Révision, contrôle technique, vérification : YAK te prévient' }, { key: 'note', label: 'Détails', type: 'note' }] },
  flux: { icon: Workflow, does: 'Une collecte ou un contrôle qui se répète', one: 'l’automatisation', add: 'Nouvelle automatisation', base: { type: 'flux', state: 'actif' }, fields: [{ key: 'title', label: 'Nom', required: true, full: true }, PROJ, { key: 'state', label: 'État', type: 'select', options: STATES.flux }] },
  evenement: { icon: CalendarDays, does: 'Un événement récolté sur le web', one: 'l’événement', add: 'Nouvel événement', base: { type: 'evenement', state: 'garde' }, fields: [{ key: 'title', label: 'Titre', required: true, full: true }, PROJ, { key: 'state', label: 'État', type: 'select', options: STATES.evenement }, { key: 'start', label: 'Date', type: 'date', required: true }, { key: 'at', label: 'Heure', type: 'time' }, { key: 'end', label: 'Dernier jour', type: 'date' }, { key: 'place', label: 'Lieu' }, { key: 'url', label: 'Page', type: 'url' }, { key: 'note', label: 'Description', type: 'note' }] },
  piece: { icon: ReceiptText, does: 'Lignes, TVA, numéro automatique et PDF', one: 'la pièce', add: 'Nouveau devis', base: { type: 'piece', state: 'brouillon' }, fields: [{ key: 'title', label: 'Objet', required: true }, PROJ] },
  service: { icon: Plug, does: 'Paiement, e-mails, mesure d’audience', one: 'le service', add: 'Nouveau service', base: { type: 'service', state: 'ligne' }, fields: [{ key: 'title', label: 'Service', required: true }, PROJ, { key: 'category', label: 'Rôle', type: 'list', list: ['Paiement', 'E-mails', 'Mesure d’audience', 'Stockage', 'Erreurs', 'Domaine', 'IA'] }, { key: 'state', label: 'État', type: 'select', options: STATES.service }, { key: 'url', label: 'Console', type: 'url' }, { key: 'note', label: 'Détails', type: 'note' }] },
  commande: { icon: Terminal, does: 'Une commande à copier d’un clic', one: 'la commande', add: 'Nouvelle commande', base: { type: 'commande', state: 'ok' }, fields: [{ key: 'title', label: 'À quoi elle sert', required: true }, PROJ, { key: 'body', label: 'Commande', type: 'note', required: true, hint: 'Pas de mot de passe ni de clé ici : mets-les dans Accès et clés' }] },
  companies: { icon: Building2, does: 'SIREN, TVA, Kbis et dirigeant', one: 'la société', add: 'Nouvelle société', base: {}, fields: [{ key: 'name', label: 'Raison sociale', required: true }, { key: 'legal', label: 'Forme juridique', type: 'list', list: ['SAS', 'SASU', 'SARL', 'EURL', 'Entreprise individuelle', 'SCI', 'SA', 'Association'] }, { key: 'siren', group: 'Immatriculation', label: 'SIREN' }, { key: 'siret', label: 'SIRET du siège' }, { key: 'tva', label: 'N° de TVA' }, { key: 'rcs', label: 'Ville du RCS' }, { key: 'capital', label: 'Capital' }, { key: 'address', group: 'Siège', label: 'Adresse du siège' }, { key: 'manager', label: 'Dirigeant' }, { key: 'pay', label: 'Règlement sur tes factures', hint: 'Par exemple ton IBAN' }, { key: 'naf', label: 'Code activité' }, { key: 'created', label: 'Date de création', type: 'date' }, { key: 'kbisDate', group: 'Kbis et documents', label: 'Date du dernier Kbis', type: 'date', hint: 'Rappel automatique au bout de 3 mois' }, { key: 'kbisUrl', label: 'Lien du Kbis', type: 'url', hint: 'Le PDF dans ton Google Drive' }, { key: 'statutsUrl', label: 'Lien des statuts', type: 'url' }, { key: 'note', label: 'Note', type: 'note' }] },
  mailboxes: { icon: AtSign, does: 'Une adresse à ouvrir dans ta messagerie', one: 'l’adresse', add: 'Nouvelle adresse e-mail', base: {}, fields: [{ key: 'address', label: 'Adresse e-mail', type: 'email', required: true }, PROJ, { key: 'usage', label: 'À quoi elle sert' }, { key: 'webmail', label: 'Lien de la messagerie', type: 'url', hint: 'Laisse vide pour Gmail et Outlook, ils sont reconnus' }] },
}

const pickedText = (c: Found) => c.name ? `${c.name} : fiche remplie, vérifie-la.` : 'Fiche trouvée, mais le propriétaire a masqué son nom au registre public. Écris le nom juste en dessous, le reste est rempli.'
/** Nom, SIREN ou lien collé (Pappers, societe.com…) : les données viennent du registre public de l'État */
export function Lookup({ onPick, focus = true, label = 'Remplir automatiquement', keep }: { onPick(c: Found): void; /** ouvre une fenêtre au lieu de remplir un formulaire */ keep?: boolean; focus?: boolean; label?: string }) {
  const id = useId(), [q, setQ] = useState(''), [l, setL] = useState<Found[] | null>(null), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const [what, setWhat] = useState('')
  async function go(text = q) {
    const t = text.trim(); if (t.length < 3) return setMsg('Colle un lien, un SIREN, ou écris au moins trois lettres.')
    setBusy(true); setMsg(''); setL(null); setWhat('')
    try {
      let ask = t, web: string | undefined, exact = !!sirenIn(t)
      // Adresse d'un site : son numéro est dans ses mentions légales
      if (!exact && isLink(t) && !registry(t)) { if (!localToken()) throw new Error('Pour lire un site, ouvre YAK avec « ' + LANCER + ' ». Sinon, écris le nom ou le SIREN de la société.'); const s = await companyOfSite(t, readPage, setWhat).catch(e => { throw new Error(`Site non lu : ${(e as Error).message}. Écris le nom ou le SIREN de la société.`) }); web = s.site; exact = !!s.siren; ask = s.siren ?? s.name ?? ''; if (!exact) setMsg(`Aucun SIREN sur ${hostOf(web)}. Voici les sociétés qui portent ce nom : vérifie avant de choisir.`) }
      setWhat('Recherche au registre'); const r = (await findCompany(ask)).map(x => web ? { ...x, web } : x)
      if (r.some(x => !x.name)) { const { KNOWN_COMPANY: k } = await import('./lib/known'); for (const x of r) if (!x.name && x.siren === k.siren) { x.name = k.name; x.address ||= k.address } }
      if (r.length === 1 && exact) { onPick(r[0]); setMsg(keep ? '' : pickedText(r[0])) } else { setL(r); if (!r.length) setMsg(web ? `Aucun SIREN sur ${hostOf(web)}, et aucune société à ce nom. Écris le nom exact ou le SIREN.` : 'Aucune société trouvée. Essaie avec le SIREN.') }
    } catch (e) { setMsg((e as Error).message) } finally { setBusy(false); setWhat('') }
  }
  return <div className="lookup"><label htmlFor={id}>{label}</label><div className="with"><input id={id} autoFocus={focus} placeholder="Nom, SIREN, site web ou lien Pappers" value={q} onChange={e => setQ(e.target.value)} onPaste={e => { const t = e.clipboardData.getData('text'); if (sirenIn(t) || isLink(t)) { e.preventDefault(); setQ(t.trim()); go(t) } }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); go() } }} /><button type="button" className="btn" disabled={busy} onClick={() => go()}>{busy ? 'Recherche…' : 'Chercher'}</button></div>
    {busy && what && <p className="lkmsg" role="status">{what}…</p>}{msg && <p className={/^(Aucun|Site non|Pour lire|Je ne|L’annuaire|Trop|Recherche refusée)/.test(msg) ? 'lkmsg warnm' : 'lkmsg'} role="status">{msg}</p>}{l && l.length > 0 && <ul className="hits">{l.map(c => <li key={c.siren}><button type="button" onClick={() => { onPick(c); if (!keep) { setL(null); setMsg(pickedText(c)) } }}><b>{c.name || 'Nom masqué au registre'}</b><span>{[c.siren, c.address?.match(/\d{5} .*/)?.[0], c.activity, c.legal, c.staff, c.closed && 'fermée'].filter(Boolean).join(', ')}</span></button></li>)}</ul>}<small>Avec l’adresse d’un site, YAK lit ses mentions légales pour trouver la société. Les informations viennent du registre public.</small></div>
}
/** Peu de choix et des mots courts : tout est visible, un seul clic suffit */
const fitsLine = (o: Record<string, string>) => { const l = Object.values(o); return l.length <= 4 && l.join('').length <= 34 }
/** Raccourcis de date */
const SHORT = (now: string): [string, string][] => { const w = new Date(now + 'T12:00').getDay(); return [['Aujourd’hui', now], ['Demain', addDays(now, 1)], ['Lundi', addDays(now, (8 - w) % 7 || 7)], ['7 jours', addDays(now, 7)], ['30 jours', addDays(now, 30)]] }
export function EntityForm({ coll, item, preset, onClose }: { coll: FormColl; item?: { id: string }; preset?: object; onClose(): void }) {
  const { data, save, patch, apply, remove, store, toast, project, access } = useApp(), f = FORMS[coll], uid = useId()
  const [v, setV] = useState<Record<string, any>>(() => {
    const s: Record<string, any> = { ...f.base, ...(coll === 'deadlines' || coll === 'money' ? { date: today() } : {}), ...preset, ...item }
    for (const x of f.fields) if (x.type === 'amount' && typeof s[x.key] === 'number') s[x.key] = (s[x.key] / 100).toFixed(2).replace('.', ',')
    return s
  })
  const [err, setErr] = useState<Record<string, string>>({}), [filled, setFilled] = useState<string[]>([]), again = useRef(false), titleKey = f.fields.find(x => x.required)?.key ?? 'title', tip = insight(coll, v, data, item?.id), ref1 = coll === 'money' && v.kind === 'income' && !v.ref ? nextRef(data, v.projectId) : undefined
  // Quitter un champ complète les autres à partir de tes données, sans rien remplacer
  const complete = (key: string, now = v) => { const x = autofill(coll, key, now, data), k = Object.keys(x).filter(y => y !== key); if (Object.keys(x).length) setV(s => ({ ...s, ...x })); if (k.length) { setFilled(k); setTimeout(() => { const el = document.activeElement; if (el instanceof HTMLInputElement && k.some(y => el.id === uid + y)) el.select() }) } }
  const split = useRef<'now' | 'all' | null>(null), [price, setPrice] = useState(false), [sure, setSure] = useState(false), box = useRef<HTMLFormElement>(null)
  const [file, setFile] = useState<File | null>(null)
  const [busy, setBusy] = useState(false), [from, setFrom] = useState('main'), fresh = coll === 'money' && !item
  const sites = coll === 'money' && v.projectId ? data.items.filter(i => i.type === 'chantier' && i.projectId === v.projectId) : []
  const shown = (x: Field) => x.type === 'site' ? sites.length > 0 : !x.show || x.show(v)
  const canUpload = coll === 'docs' && !!store.upload
  // L'essentiel d'abord : une rubrique facultative et vide reste repliée, et dit ce qu'elle contient
  const list0 = f.fields.filter(shown), sectOf = new Map<string, string | undefined>(); let sect: string | undefined; for (const x of list0) { if (x.group) sect = x.group; sectOf.set(x.key, sect) }
  const [open, setOpen] = useState<Record<string, boolean>>({}), start0 = useRef({ ...f.base, ...preset, ...item } as Record<string, unknown>), inside = (g: string) => list0.filter(x => sectOf.get(x.key) === g), has = (x: Field, o: Record<string, any>) => { const y = o[x.key]; return !(y === undefined || y === null || y === '' || y === false || y === 'none' || Array.isArray(y) && !y.length) && y !== (f.base as Record<string, unknown>)[x.key] }
  const isOpen = (g?: string) => !g || (open[g] ?? (g === 'Quand' || inside(g).some(x => x.required && !has(x, v) || !!err[x.key] || has(x, start0.current)) || g === 'Facture et TVA' && !!v.open || list0.length <= 6))
  const brief = (g: string) => { const l = inside(g), on = l.filter(x => has(x, v)).map(x => x.type === 'date' ? day(v[x.key]) : x.options?.[v[x.key]] ?? String(v[x.key])).slice(0, 3); return on.length ? on.join(', ') : l.slice(0, 4).map((x, i) => i && /^.[a-zà-ÿ’]/.test(x.label) ? x.label[0].toLowerCase() + x.label.slice(1) : x.label).join(', ') }
  async function submit(e: FormEvent) {
    e.preventDefault()
    const base0 = { ...preset, ...item } as { wait?: string }, bad: Record<string, string> = {}, out: Record<string, any> = { ...v }
    for (const x of f.fields) {
      if (!shown(x)) { if (x.key === 'repeat') out.repeat = 'none'; else delete out[x.key]; continue }
      if (x.type === 'nets') { if (!v[x.key]?.length) delete out[x.key]; continue }
      if (x.type === 'steps') { const l = ((v[x.key] ?? []) as Step[]).map(s => ({ ...s, t: s.t.trim() })).filter(s => s.t); if (l.length) out[x.key] = l; else delete out[x.key]; continue }
      const val = typeof v[x.key] === 'string' ? v[x.key].trim() : v[x.key]
      if (x.key === 'url' && file) continue
      if (val === undefined || val === null || val === '' || val === false) { if (x.required) bad[x.key] = 'À remplir'; if (coll === 'tasks' && x.key === 'wait' && base0.wait !== undefined) { out.wait = ''; continue } delete out[x.key]; continue }
      out[x.key] = val
      if (x.type === 'amount') { const a = parseAmount(String(val)); if (a === null) bad[x.key] = 'Écris un montant, par exemple 29,90'; else out[x.key] = a }
      if (x.type === 'amount' && coll === 'money' && out[x.key] === 0) bad[x.key] = 'Le montant doit être supérieur à zéro'
      if (x.type === 'date' && !/^(19|20)\d\d-\d\d-\d\d$/.test(val)) bad[x.key] = 'Vérifie l’année'
      if (x.type === 'number') { const n = Number(String(val).replace(',', '.')); if (!(x.dec ? Number.isFinite(n) : Number.isInteger(n)) || n < 0 || n > (x.max ?? 1e7)) bad[x.key] = x.max ? `Un nombre${x.dec ? '' : ' entier'} entre 0 et ${x.max}` : 'Un nombre entier'; else out[x.key] = n }
      if (x.type === 'url') { const u = safeUrl(val); if (!u) bad[x.key] = 'Adresse web non reconnue'; else out[x.key] = u }
      if (x.type === 'email' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) bad[x.key] = 'Adresse e-mail non reconnue'
    }
    if (out.end && out.end < (out.date ?? out.start ?? '')) bad.end = 'Doit être après la date de départ'
    if (out.due && coll === 'money' && out.due < out.date) bad.due = 'Doit être après la date de la facture'
    if (coll === 'tasks') { if (out.repeat === 'none') delete out.repeat; else { out.due ??= today(); if (!item || (item as { due?: string }).due !== out.due) out.anchor = out.due } }
    if (coll === 'deadlines') out.category ??= 'Administratif'
    if (coll === 'docs') out.category ??= 'Autre'
    if (coll === 'companies') for (const k of ['siren', 'siret'] as const) if (out[k]) { out[k] = cleanId(out[k]); if (out[k].length !== (k === 'siren' ? 9 : 14) || !luhn(out[k])) bad[k] = 'Numéro invalide, vérifie les chiffres' }
    if (coll === 'offre' || coll === 'achat') if (out.asin) { const a = asinOf(out.asin); if (a) out.asin = a; else bad.asin = '10 lettres ou chiffres, ou le lien de la page Amazon' }
    if (coll === 'companies') { if (out.siren && out.siret && !bad.siret && !out.siret.startsWith(out.siren)) bad.siret = 'Ce SIRET n’appartient pas à ce SIREN'; if (out.tva && out.siren && /^FR\s?\d/i.test(out.tva) && cleanId(out.tva).slice(-9) !== out.siren) bad.tva = 'Ce numéro de TVA ne correspond pas au SIREN'; if (out.kbisDate && out.kbisDate > today()) bad.kbisDate = 'Cette date est dans le futur' }
    const ac = access(out.projectId), rb = rubOf(collOf(coll), out); if (!ac.mine && (!ac.edit || !rb || !ac.parts?.includes(rb))) bad.projectId = ac.edit ? 'Cette rubrique n’est pas partagée avec toi dans ce dossier' : 'Tu ne peux que lire ce dossier'
    const linkTo = out.linkTo; delete out.linkTo
    setErr(bad)
    if (Object.keys(bad).length) { again.current = false; setOpen(o => ({ ...o, ...Object.fromEntries(Object.keys(bad).map(k => [sectOf.get(k) ?? '', true])) })); setTimeout(() => document.getElementById(uid + Object.keys(bad)[0])?.focus(), 30); return }
    let gone: string | undefined
    if (file && store.upload) {
      if (file.size > 20 * 1024 * 1024) return setErr({ url: 'Fichier trop lourd, 20 Mo au maximum' })
      setBusy(true)
      const old = out.path
      try { Object.assign(out, await store.upload(file)) } catch (x) { setBusy(false); return toast(`Fichier non envoyé : ${(x as Error).message}`, true) }
      gone = old
    }
    if (coll === 'deadlines' && (!item || (item as { date?: string }).date !== out.date)) out.anchor = out.date
    // Un abonnement qui change de prix : le passé, déjà compté, ne bouge pas sans ton accord
    const sub0 = item as Data['money'][number] | undefined
    if (coll === 'money' && sub0 && sub0.repeat !== 'none' && !sub0.open && out.repeat === sub0.repeat && out.amount !== sub0.amount && sub0.date < today()) {
      if (!split.current) { setPrice(true); setBusy(false); return }
      if (split.current === 'now') { const next = occurrences(sub0, today(), addDays(today(), 400))[0]; if (!next || out.end && out.end < next) { split.current = null; setPrice(false); setBusy(false); return setErr({ amount: 'Aucun paiement ne reste à venir : le nouveau prix ne servirait pas' }) } apply([{ c: 'money', id: sub0.id, part: { end: addDays(next, -1) } }, { c: 'money', item: { ...out, id: newId(), date: next, anchor: sub0.anchor ?? sub0.date, createdAt: new Date().toISOString() } as Data['money'][number] }], `Nouveau prix à partir du ${day(next)}`); return onClose() }
    }
    // Payée depuis sa fiche : même effet que le bouton « Encaissé »
    if (coll === 'money' && sub0?.open && !out.open && out.date === sub0.date) { out.issued = sub0.issued ?? sub0.date; out.date = today(); delete out.due }
    if (coll === 'money' && sub0?.anchor && out.date !== sub0.date) delete out.anchor
    const nid = item?.id ?? newId(), was = item as Record<string, unknown> | undefined, part = was && Object.fromEntries(Object.keys({ ...was, ...out }).filter(k => JSON.stringify(out[k]) !== JSON.stringify(was[k])).map(k => [k, out[k]]))
    if (part) { if (Object.keys(part).length) { patch<Coll>(collOf(coll), nid, part as never, gone ? undefined : 'Modifié'); if (gone) { toast('Fichier remplacé'); store.removeFile?.(gone).catch(() => {}) } } }
    else save<Coll>(collOf(coll), { ...out, id: nid, createdAt: v.createdAt ?? new Date().toISOString() } as Data[Coll][number], 'Ajouté')
    const lp = coll === 'companies' && project(linkTo)
    if (lp) patch('projects', lp.id, { companyId: nid })
    if (again.current) { again.current = false; setBusy(false); setFile(null); setFilled([]); setV(o => { const n = { ...o }; for (const k of [titleKey, 'amount', 'note', 'steps', 'ref', 'asin', 'sku', 'url', 'email', 'phone', 'qty', 'doc']) delete n[k]; return n }); document.getElementById(uid + titleKey)?.focus(); return }
    onClose()
  }
  return (
    <Modal guard wide icon={f.icon} sub={item ? project((item as { projectId?: string }).projectId)?.name ?? (f.fields.some(x => x.key === 'projectId') ? 'Sans projet' : undefined) : f.does} title={item ? 'Modifier ' + f.one : f.add} onClose={onClose}>
      {fresh && <div className="sources"><Segment label="D’où vient le mouvement" value={from} onChange={setFrom} options={{ main: 'À la main', stripe: 'Depuis Stripe', excel: 'Excel et CSV' }} /></div>}
      {fresh && from !== 'main' && <Suspense fallback={<p className="body quiet">Ouverture…</p>}><MoneySource key={from} from={from} projectId={(preset as { projectId?: string } | undefined)?.projectId} onClose={onClose} /></Suspense>}
      <form className="two" hidden={from !== 'main'} ref={box} onSubmit={submit} noValidate>
        {(coll === 'companies' || coll === 'contacts' && !item) && <Lookup focus={coll === 'companies'} label={coll === 'contacts' ? 'Contact dans une entreprise ? Remplis-la d’un coup' : undefined} onPick={o => { setV(s => coll === 'contacts' ? { ...s, name: s.name || o.name, org: o.name, siren: o.siren, address: o.address } : { ...s, ...Object.fromEntries(Object.entries(o).filter(x => x[1] !== undefined && x[1] !== '' && !['activity', 'staff', 'sites', 'heads', 'money', 'marks', 'hidden'].includes(x[0]))) }); setErr({}); if (!o.name) setTimeout(() => document.getElementById(uid + 'name')?.focus(), 30) }} />}
        {f.fields.filter(shown).filter(x => x.group || isOpen(sectOf.get(x.key))).map((x, i) => {
          const opts = [...new Set([...suggest(coll, x.key, data, v), ...x.list ?? []])], id = uid + x.key, set = (val: string) => { setV(s => ({ ...s, [x.key]: val })); if (err[x.key]) setErr(({ [x.key]: _, ...rest }) => rest) }
          const props = { id, value: v[x.key] ?? '', onChange: (e: { target: { value: string } }) => { set(e.target.value); if (filled.includes(x.key)) setFilled(l => l.filter(k => k !== x.key)) }, onBlur: (e: { relatedTarget: EventTarget | null }) => { if (!(e.relatedTarget instanceof HTMLButtonElement)) complete(x.key) }, 'aria-invalid': !!err[x.key], 'aria-describedby': err[x.key] || x.hint ? id + 'h' : undefined, autoFocus: i === 0 && coll !== 'companies', 'data-first': i === 0 && coll !== 'companies' || undefined }
          return (
            <Fragment key={x.key}>{x.group && <h3 className="fgroup"><button type="button" aria-expanded={isOpen(x.group)} onClick={() => setOpen(o => ({ ...o, [x.group!]: !isOpen(x.group) }))}><ChevronDown size={16} aria-hidden />{x.group}{!isOpen(x.group) && <small>{brief(x.group)}</small>}</button></h3>}{isOpen(sectOf.get(x.key)) && <div className={(x.type === 'kind' || x.type === 'steps' || x.type === 'nets' || x.type === 'note' || x.full || x.type === 'select' && fitsLine(x.options!) && Object.values(x.options!).join('').length > 22 ? 'field full' : 'field') + (filled.includes(x.key) ? ' auto' : '')} data-k={x.key}>
              {x.type !== 'kind' && x.type !== 'check' && x.type !== 'steps' && x.type !== 'nets' && <label htmlFor={id}>{x.label}</label>}
              {x.type === 'project' ? <ProjectSelect value={v[x.key] ?? ''} onChange={set} />
                : x.type === 'repeat' ? <Select {...props}>{Object.entries(REPEAT).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
                : x.type === 'site' ? <Select {...props}><option value="">Aucun</option>{sites.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}</Select>
                : x.type === 'select' && fitsLine(x.options!) ? <Segment id={id} label={x.label} value={v[x.key] ?? ''} onChange={set} options={x.options!} />
                : x.type === 'select' ? <Select {...props}>{Object.entries(x.options!).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select>
                : x.type === 'nets' ? <><span className="lab">{x.label}</span><div className="chips">{Object.entries(NETS).filter(([k]) => k !== 'google' && k !== 'whatsapp' || (v[x.key] ?? []).includes(k)).map(([k, [l]]) => <button type="button" key={k} className="chip sm" aria-pressed={(v[x.key] ?? []).includes(k)} onClick={() => setV(s => ({ ...s, [x.key]: (s[x.key] ?? []).includes(k) ? s[x.key].filter((y: string) => y !== k) : [...s[x.key] ?? [], k] }))}>{l}</button>)}</div></>
                : x.type === 'steps' ? <Steps value={v[x.key] ?? []} onChange={l => setV(s => ({ ...s, [x.key]: l }))} />
                : x.type === 'note' ? <textarea {...props} autoFocus={false} rows={3} />
                : x.type === 'check' ? <label className="switch"><input id={id} type="checkbox" role="switch" checked={!!v[x.key]} onChange={e => setV(s => ({ ...s, [x.key]: e.target.checked }))} />{x.label}</label>
                : x.type === 'kind' ? <Segment label={x.label} value={v.kind} onChange={set} options={{ expense: 'Dépense', income: 'Revenu' }} />
                : opts.length > 0 && x.type !== 'date' && x.type !== 'time' ? <Suggest {...props} value={String(v[x.key] ?? '')} options={opts} type="text" inputMode={x.type === 'amount' ? 'decimal' : x.type === 'number' ? 'numeric' : x.type === 'url' ? 'url' : undefined} />
                : <input {...props} type={x.type === 'date' ? 'date' : x.type === 'time' ? 'time' : x.type === 'email' ? 'email' : x.type === 'tel' ? 'tel' : 'text'} inputMode={x.type === 'amount' ? 'decimal' : x.type === 'number' ? 'numeric' : x.type === 'url' ? 'url' : undefined} autoComplete="off" disabled={x.key === 'url' && !!file} />}
              {x.key === 'url' && canUpload && <input type="file" aria-label="Ou envoyer un fichier" onChange={e => setFile(e.target.files?.[0] ?? null)} />}
              {x.type === 'date' && ['due', 'date', 'end', 'start'].includes(x.key) && <span className="dchips">{SHORT(today()).filter(([, d]) => x.key !== 'end' || d > today()).map(([l, d]) => <button type="button" key={l} aria-pressed={v[x.key] === d} onClick={e => { set(v[x.key] === d && !x.required ? '' : d); e.currentTarget.dispatchEvent(new Event('input', { bubbles: true })) }}>{l}</button>)}</span>}{x.type === 'date' && v[x.key] && <small className="dread">{day(v[x.key], true)}</small>}
              {x.key === 'ref' && ref1 && <span className="dchips"><button type="button" onClick={() => set(ref1)}>Suivant : {ref1}</button></span>}
              {(err[x.key] || filled.includes(x.key) || x.hint) && <small id={id + 'h'} className={err[x.key] ? 'err' : ''}>{err[x.key] || (filled.includes(x.key) ? 'Rempli depuis tes données' : x.hint)}</small>}
            </div>}</Fragment>)
        })}
        {(tip.lines.length > 0 || tip.warn) && <div className="insight" role="status">{tip.lines.map(([l, x, b]) => <div key={l}><span>{l}</span><b className={b ? 'err' : ''}>{x}</b></div>)}{tip.warn && <p>{tip.warn}</p>}</div>}
        {price && <div className="leave full" role="alert"><b>Ce prix change à partir de quand ?</b><span className="btns"><button type="button" className="btn ghost sm" onClick={() => { split.current = 'all'; box.current!.requestSubmit() }}>Corriger aussi le passé</button><button type="button" className="btn sm" onClick={() => { split.current = 'now'; box.current!.requestSubmit() }}>À partir du prochain paiement</button></span></div>}
        <footer>{item && <button type="button" className={sure ? 'btn red del' : 'btn ghost del'} onClick={() => { if (!sure) return setSure(true); const path = (item as { path?: string }).path; if (path) store.removeFile?.(path).catch(() => {}); remove([[collOf(coll), item.id]], 'Supprimé'); onClose() }}><Trash2 size={16} />{sure ? 'Confirmer la suppression' : 'Supprimer'}</button>}<button type="button" className="btn ghost cancel" onClick={onClose}>Annuler</button>{!item && <button type="button" className="btn ghost" disabled={busy} onClick={e => { again.current = true; e.currentTarget.form!.requestSubmit() }}>Ajouter et continuer</button>}<button className="btn" disabled={busy} title={TOUCHE + ' Entrée'}>{busy ? 'Envoi…' : item ? 'Enregistrer' : 'Ajouter'}</button></footer>
      </form>
    </Modal>
  )
}
/** Étapes d'une tâche ; Entrée ajoute la suivante */
export function Steps({ value, onChange }: { value: Step[]; onChange(l: Step[]): void }) {
  const [t, setT] = useState(''), add = () => { if (t.trim()) onChange([...value, { t: t.trim(), ok: false }]); setT('') }
  return <fieldset className="steps2"><legend>Étapes{value.length > 0 && <span> {value.filter(s => s.ok).length} sur {value.length}</span>}</legend>
    {value.map((s, i) => <div key={i} className="stepline"><Tick on={s.ok} label={'Étape faite : ' + s.t} onClick={() => onChange(value.map((x, k) => k === i ? { ...x, ok: !x.ok } : x))} /><input aria-label={`Étape ${i + 1}`} value={s.t} onChange={e => onChange(value.map((x, k) => k === i ? { ...x, t: e.target.value } : x))} /><IconBtn icon={X} label={'Retirer l’étape ' + (i + 1)} onClick={() => onChange(value.filter((_, k) => k !== i))} /></div>)}
    <div className="stepline"><Plus size={18} aria-hidden /><input aria-label="Nouvelle étape" placeholder="Ajouter une étape, puis Entrée" value={t} onChange={e => setT(e.target.value)} onBlur={add} onKeyDown={e => { if (e.key === 'Enter' && t.trim()) { e.preventDefault(); add() } }} /></div></fieldset>
}
/** Filtre commun aux listes générales : texte et projet */
export function useFilter(label: string) {
  const { data } = useApp(), [q, setQ] = useState(''), [pid, setPid] = useState(''), words = fold(q).split(/\s+/).filter(Boolean)
  const known = new Set(data.projects.map(p => p.id))
  return {
    on: !!(q.trim() || pid), clear: () => { setQ(''); setPid('') },
    test: (id: string | undefined, ...s: (string | undefined)[]) => { if (!pid && !words.length) return true; if (pid && (pid === '-' ? known.has(id ?? '') : id !== pid)) return false; const t = fold(s.filter(Boolean).join(' ')); return words.every(w => t.includes(w)) },
    node: <div className="filter"><label className="fsearch"><Search size={16} aria-hidden /><input type="search" aria-label={label} placeholder={label} value={q} onChange={e => setQ(e.target.value)} /></label><label className="fproj"><ListFilter size={16} aria-hidden /><Select aria-label="Filtrer par projet" value={pid} onChange={e => setPid(e.target.value)}><option value="">Tous les projets</option>{[...data.projects].sort((a, b) => a.name.localeCompare(b.name)).map(p => <option key={p.id} value={p.id}>{p.name}</option>)}<option value="-">Sans projet</option></Select></label></div>,
  }
}
export type Filter = ReturnType<typeof useFilter>
export function Segment({ id, label, value, options, onChange }: { id?: string; label: string; value: string; options: Record<string, string>; onChange(v: string): void }) {
  const box = useRef<HTMLDivElement>(null)
  // Au téléphone, le choix actif reste visible dans la capsule qui défile
  useEffect(() => { const f = requestAnimationFrame(() => { const b = box.current, x = b?.querySelector<HTMLElement>('[aria-pressed=true]'); if (b && x && b.scrollWidth > b.clientWidth) b.scrollLeft = x.offsetLeft - b.offsetLeft - (b.clientWidth - x.offsetWidth) / 2 }); return () => cancelAnimationFrame(f) }, [value])
  return <div ref={box} id={id} className="segment" role="group" aria-label={label}>{Object.entries(options).map(([k, l]) => <button type="button" key={k} aria-pressed={k === value} onClick={() => onChange(k)}>{l}</button>)}</div>
}

/** Choix d'affichage gardé sur cet appareil */
export function useKept<T extends string>(key: string, first: T, ok: readonly string[]) {
  const [v, set] = useState<T>(() => { try { const x = localStorage.getItem(key); return x && ok.includes(x) ? x as T : first } catch { return first } })
  return [v, (x: T) => { set(x); try { localStorage.setItem(key, x) } catch { /* choix gardé pour cette visite */ } }] as const
}
export function useMedia(q: string) {
  const [on, set] = useState(() => matchMedia(q).matches)
  useEffect(() => { const m = matchMedia(q), f = () => set(m.matches); m.addEventListener('change', f); return () => m.removeEventListener('change', f) }, [q])
  return on
}

/** Ouvre les formulaires d'ajout, de modification et la confirmation de suppression */
const MoneySource = later(() => import('./pages/MoneySources'), 'MoneySource')
const PieceHost = later(() => import('./pages/Pieces'), 'PieceHost')
export function useForms() {
  const { remove, store } = useApp()
  const [form, setForm] = useState<{ coll: FormColl; item?: any; preset?: object; after?(): void } | null>(null)
  const [del, setDel] = useState<{ coll: FormColl; item: any } | null>(null)
  const name = del && (del.item.title ?? del.item.label ?? del.item.name ?? del.item.address)
  return {
    active: !!form || !!del,
    add: (coll: FormColl, preset?: object, after?: () => void) => setForm({ coll, preset, after }),
    edit: (coll: FormColl, item: object) => setForm({ coll, item }),
    actions: (coll: FormColl, item: any) => <span className="acts"><IconBtn icon={Pencil} label="Modifier" onClick={() => setForm({ coll, item })} /><IconBtn icon={Trash2} label="Supprimer" danger onClick={() => setDel({ coll, item })} /></span>,
    node: <>
      {form?.coll === 'piece' ? <Suspense fallback={null}><PieceHost item={form.item} preset={form.preset} onClose={() => { const f = form.after; setForm(null); f?.() }} /></Suspense> : form && <EntityForm coll={form.coll} item={form.item} preset={form.preset} onClose={() => { const f = form.after; setForm(null); f?.() }} />}
      {del && <Confirm title={'Supprimer ' + FORMS[del.coll].one + ' ?'} text={`« ${name} » sera supprimé.${del.item.path ? ' Le fichier envoyé sera effacé pour de bon.' : ''}`} action="Supprimer" onClose={() => setDel(null)}
        onYes={() => { if (del.item.path) store.removeFile?.(del.item.path).catch(() => {}); remove([[collOf(del.coll), del.item.id]], 'Supprimé') }} />}
    </>,
  }
}
export type Forms = ReturnType<typeof useForms>

export function useDone() {
  const { patch, setPay, data } = useApp()
  return {
    task: (t: Data['tasks'][number]) => { const p = t.done ? statePart(t, 'todo', today()) : donePart(t, today()); { const free = p.done ? freedBy(t.id, data.tasks) : []; patch('tasks', t.id, p, t.done ? 'Tâche rouverte' : p.done ? `Tâche terminée${free.length ? `. À toi : ${free[0].title}${free.length > 1 ? ` et ${free.length - 1} autre${free.length > 2 ? 's' : ''}` : ''}` : ''}` : `Fait. Prochaine fois : ${day(p.due!)}`) } },
    deadline: (d: Data['deadlines'][number]) => {
      if (!d.done && d.amount) setPay({ label: d.title, amount: d.amount, projectId: d.projectId, date: today(), kind: 'expense', repeat: 'none' })
      if (d.repeat === 'none' || d.done) return patch('deadlines', d.id, { done: !d.done }, d.done ? 'Échéance rouverte' : 'Échéance terminée')
      const next = nextDate(d.date, d.repeat, d.anchor)
      patch('deadlines', d.id, { date: next, anchor: d.anchor ?? d.date }, `Fait. Prochaine fois : ${day(next)}`)
    },
  }
}
export const Tick = ({ on, label, onClick }: { on?: boolean; label: string; onClick(): void }) => <button className="tick" role="checkbox" aria-checked={!!on} aria-label={label} onClick={onClick} />

/** N'affiche qu'une partie d'une longue liste, avec un bouton pour la suite. L'écran reste rapide avec des milliers de fiches. */
export function useMore<T>(l: T[], step = 60, key: unknown = ''): [T[], ReactNode] {
  const [n, setN] = useState(step), was = useRef(key); if (was.current !== key) { was.current = key; if (n !== step) setN(step) }
  const left = l.length - n; return [left > 0 ? l.slice(0, n) : l, left > 0 ? <button className="btn ghost more" onClick={() => setN(n + step * 3)}>Voir la suite ({left})</button> : null]
}
