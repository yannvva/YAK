import { openGoal, openLaunch, openNote } from '../lib/pick'
import { useState } from 'react'
import { Workflow as WorkflowI, Brain, FileSpreadsheet, FolderPlus, KeyRound, Mail, Megaphone, NotebookPen, Plus, type LucideIcon, ListTree, Target, Split as Workflow2, Camera } from 'lucide-react'
import { newId, useApp } from '../ctx'
import { FORMS, Modal, ProjectSelect, useForms, type FormColl } from '../ui'
import { ITEM_PAGE, pagesOf, type ItemType, type Project } from '../types'
import { STATES } from '../types'
import { QuickAdd } from '../bits'
import { SecretForm } from './Vault'

type Entry = { key: string; label: string; does: string; icon: LucideIcon; form?: FormColl; preset?: object; run?(p?: Project): void; need?: boolean }
const MAIN = ['Au quotidien', 'Argent', 'Dossier et accès', 'YAK']
/** Tout ce qu'on peut créer, trié selon le projet choisi */
export function CreateMenu({ start, onProject, onClose }: { start: string; onProject(): void; onClose(): void }) {
  const { project, save, go, setDraft } = useApp(), forms = useForms(), [pid, setPid] = useState(start), [secret, setSecret] = useState(false), [more, setMore] = useState(false), p = project(pid), on = p && pagesOf(p), F = (form: FormColl, preset?: object, label?: string, does?: string): Entry => ({ key: form + (label ?? ''), form, preset, icon: FORMS[form].icon, label: label ?? FORMS[form].add.replace(/^(Nouveau|Nouvelle|Nouvel) /, '').replace(/^./, c => c.toUpperCase()), does: does ?? FORMS[form].does })
  const groups: [string, Entry[]][] = [
    ['Au quotidien', [F('tasks'), F('rdv'), F('deadlines'), { key: 'note', label: 'Note', does: 'Un texte libre, rangé dans le dossier', icon: NotebookPen, need: true, run: x => { const at = new Date().toISOString(), id = newId(); save('notes', { id, projectId: x!.id, title: '', body: '', createdAt: at, updatedAt: at }); go(`projet/${x!.id}/notes`); openNote(id) } }, { key: 'mail', label: 'E-mail', does: 'Écrire depuis une de tes boîtes', icon: Mail, run: x => { setDraft({ projectId: x?.id }); go('mail') } }]],
    ['Argent', [{ key: 'ticket', label: 'Ticket ou facture d’achat', does: 'Une photo : montant, TVA et projet se remplissent', icon: Camera, run: () => go('argent/ticket') }, F('piece', { pk: 'devis' }, 'Devis'), F('piece', { pk: 'facture' }, 'Facture à envoyer', 'Avec tes lignes, le numéro et le PDF'), F('money', { kind: 'income', open: true }, 'Facture déjà faite', 'Faite ailleurs, à encaisser et à relancer'), F('money', { kind: 'expense' }, 'Dépense', 'Un achat ou un abonnement'), F('money', { kind: 'income' }, 'Revenu', 'Un paiement reçu')]],
    ['Réseaux sociaux', [{ key: 'reseau', label: 'Compte social', does: FORMS.reseau.does, icon: FORMS.reseau.icon, run: x => { go(x ? `projet/${x.id}/reseaux` : 'reseaux') } }, F('post')]],
    ['Activité', (['offre', 'achat', 'produit', 'chantier', 'materiel', 'fonction', 'bug'] as FormColl[]).map(t => F(t))], ['Site et technique', (['env', 'base', 'service', 'commande'] as FormColl[]).map(t => F(t))],
    ['Dossier et accès', [F('docs'), F('contacts'), F('mailboxes'), F('companies'), { key: 'secret', label: 'Accès ou clé', does: 'Mot de passe, clé API, SSH ou base, chiffré', icon: KeyRound, run: () => setSecret(true) }, { key: 'import', label: 'Import Excel ou Word', does: 'Mettre à jour tout un dossier d’un coup', icon: FileSpreadsheet, need: true, run: x => go(`projet/${x!.id}/importer`) }]],
    ['Automatiser', [{ key: 'proc', label: 'Procédure', does: 'Toutes les tâches d’un coup, datées et liées', icon: ListTree, run: x => openLaunch({ projectId: x?.id }) }, { key: 'regle', label: 'Règle', does: 'Quand il se passe quelque chose, préparer la suite', icon: Workflow2, run: () => go('valider/regles') }, { key: 'objectif', label: 'Objectif', does: 'Une cible et une date, suivies toutes seules', icon: Target, run: x => { go(x ? 'projet/' + x.id : 'objectifs'); setTimeout(() => openGoal(x?.id), 60) } }, { key: 'flux', label: 'Automatisation', does: 'Récupérer des événements, surveiller des prix ou une page', icon: WorkflowI, run: () => { onClose(); go('flux/nouveau') } }]],
    ['YAK', [{ key: 'project', label: 'Projet', does: 'Un nouveau dossier complet', icon: FolderPlus, run: () => { onClose(); onProject() } }, { key: 'memory', label: 'Souvenir', does: 'Une règle que tes agents suivront', icon: Brain, run: () => go('agents/memoire') }, { key: 'shared', label: 'Élément commun', does: 'Une information diffusée sur tous tes sites', icon: Megaphone, run: () => go('diffusion') }]]]
  const fits = (e: Entry) => !on || !e.form || !(e.form in STATES) || e.form === 'piece' || on.includes(ITEM_PAGE[e.form as ItemType])
  if (forms.active) return forms.node
  if (secret) return <SecretForm projectId={pid || undefined} onClose={onClose} />
  return <Modal wide icon={Plus} title="Créer" onClose={onClose}><div className="body creator"><div className="ctop"><QuickAdd projectId={pid || undefined} /><ProjectSelect value={pid} onChange={setPid} none="Sans projet" /></div>
    {(p || more ? groups : groups.filter(g => MAIN.includes(g[0]))).map(([g, l]) => { const k = l.filter(fits); return k.length ? <section key={g}><h3>{g}</h3><div className="cgrid">{k.map(e => <button key={e.key} disabled={e.need && !p} title={e.need && !p ? 'Choisis d’abord un projet' : undefined} onClick={() => { if (e.form) forms.add(e.form, { projectId: pid || undefined, ...e.preset }, onClose); else { e.run!(p); if (e.key !== 'secret') onClose() } }}><span className="sicon"><e.icon size={18} aria-hidden /></span><span><b>{e.label}</b><small>{e.does}</small></span></button>)}</div></section> : null })}{!p && !more && <button className="btn ghost cmore" onClick={() => setMore(true)}>Tout afficher</button>}</div></Modal>
}
