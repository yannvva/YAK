import type { ReactNode } from 'react'
import { MessageCircle, AtSign, Banknote, CodeXml, ExternalLink, FolderOpen, Globe, HardDrive, HardHat, KeyRound, ListChecks, ShoppingCart, Users, type LucideIcon } from 'lucide-react'
import { useApp } from '../ctx'
import { eur } from '../ui'
import { ghOf, salesOf } from '../bits'
import { cash } from '../lib/stripe'
import { accountsOf } from '../lib/social'
import { amazonTotals } from '../lib/amazon'
import { ago, hostOf, monthRange, safeUrl, today, totals } from '../lib/logic'
import { driveId } from '../lib/services'
import { pagesOf, type Page, type Project } from '../types'

type Tool = { k: string; I: LucideIcon; name: string; v: ReactNode; s: string; bad?: boolean; off?: boolean; to: Page | 'modifier'; url?: string }
/** Le couteau suisse du projet : chaque outil, son état, un clic pour l'ouvrir */
export function Kit({ p, to }: { p: Project; to(x: Page | 'modifier'): void }) {
  const { data } = useApp(), now = today(), on = pagesOf(p), mine = <T extends { projectId?: string }>(l: T[]) => l.filter(x => x.projectId === p.id), url = safeUrl(p.url), c = data.checks.find(x => x.id === p.id), sick = c?.pages?.filter(x => !x.ok).length ?? 0, open = mine(data.tasks).filter(t => !t.done), late = open.filter(t => t.due && t.due < now).length, keys = mine(data.secrets).length, docs = mine(data.docs).length, people = mine(data.contacts).length, t = totals(data.money, monthRange(now.slice(0, 7))[0], now, p.id), sl = salesOf(data.sync, p)?.sales, gh = ghOf(data.sync, p)?.github, nets = accountsOf(data, p.id).length, amz = data.items.filter(i => i.type === 'offre' && i.projectId === p.id), sites = data.items.filter(i => i.type === 'chantier' && i.projectId === p.id && i.state === 'encours').length, n = (k: number, w: string, z: string) => k ? `${k} ${w}${k > 1 ? 's' : ''}` : z
  const l: (Tool | false)[] = [
    on.includes('site') && { k: 'site', I: Globe, name: 'Site', v: !url ? 'À ajouter' : !c ? 'Pas testé' : !c.ok ? 'En panne' : sick ? `${sick} page${sick > 1 ? 's' : ''} à voir` : 'En ligne', s: url ? hostOf(url) : 'Colle son adresse', bad: !!c && (!c.ok || sick > 0), off: !url, to: url ? 'site' : 'modifier', url },
    on.includes('acces') && { k: 'acces', I: KeyRound, name: 'Accès', v: n(keys, 'accès', 'À ajouter').replace('accèss', 'accès'), s: 'Mots de passe et clés', off: !keys, to: 'acces' },
    on.includes('fichiers') && { k: 'fichiers', I: FolderOpen, name: 'Fichiers', v: n(docs, 'fichier', 'Vide'), s: driveId(p.drive) ? 'Drive relié' : 'Contrats, factures, logos', off: !docs, to: 'fichiers' },
    on.includes('fichiers') && !driveId(p.drive) && { k: 'drive', I: HardDrive, name: 'Google Drive', v: 'À relier', s: 'YAK trouve le dossier', off: true, to: 'fichiers' },
    { k: 'taches', I: ListChecks, name: 'Tâches', v: n(open.length, 'à faire', 'Rien à faire').replace('faires', 'faire'), s: late ? `${late} en retard` : 'à jour', bad: late > 0, to: 'taches' },
    on.includes('amazon') && amz.length > 0 && { k: 'amazon', I: ShoppingCart, name: 'Amazon', v: eur(Math.round(amazonTotals(amz).sales)), s: 'ventes, 30 jours', to: 'amazon' },
    on.includes('chantiers') && { k: 'chantiers', I: HardHat, name: 'Chantiers', v: sites ? `${sites} en cours` : 'Aucun', s: 'avancement et montants', off: !sites, to: 'chantiers' },
    on.includes('argent') && { k: 'argent', I: Banknote, name: 'Argent', v: eur(t.net), s: sl ? `${cash(sl.d30, sl.currency)} de ventes en 30 jours` : 'résultat du mois', bad: t.net < 0, to: 'argent' },
    on.includes('contacts') && { k: 'contacts', I: Users, name: 'Contacts', v: n(people, 'contact', 'À ajouter'), s: 'clients et fournisseurs', off: !people, to: 'contacts' },
    on.includes('code') && { k: 'code', I: CodeXml, name: 'Code', v: gh ? ago(gh.pushedAt) : p.repo ? 'Relié' : 'À relier', s: gh ? 'dernier envoi' : 'GitHub', off: !p.repo, to: 'code' },
    { k: 'reseaux', I: AtSign, name: 'Réseaux', v: n(nets, 'compte', 'À ajouter'), s: 'publications et abonnés', off: !nets, to: 'reseaux' },
    { k: 'assistant', I: MessageCircle, name: 'Expert IA', v: 'Demander', s: `connaît tout ${p.name}`, to: 'assistant' },
  ]
  return <section className="kit s12" aria-label={`Outils de ${p.name}`}>{l.filter((x): x is Tool => !!x).map(({ k, I, ...x }) => <div key={k} className={x.off ? 'tool off' : 'tool'}><button onClick={() => to(x.to)}><span className="ti"><I size={19} aria-hidden /></span><span className="tn">{x.name}</span><b>{x.v}</b><small className={x.bad ? 'err' : ''}>{x.s}</small></button>{x.url && <a className="icon" href={x.url} target="_blank" rel="noopener noreferrer" aria-label={`Ouvrir ${hostOf(x.url)}`} title={`Ouvrir ${hostOf(x.url)}`}><ExternalLink size={16} /></a>}</div>)}</section>
}
