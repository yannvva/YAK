import { TOUCHE } from '../lib/poste'
import { useEffect, useRef, useState, type RefObject } from 'react'
import { useLens } from '../Glass'
import { Maximize2, X } from 'lucide-react'
import { useApp } from '../ctx'
import { Select } from '../select'
import { agentsOf, expertOf } from '../lib/presets'
import { ChatPanel } from './Chat'
import { PAGES, type Page } from '../types'
import LOGO from '../logo.webp'

const IDEAS: Record<string, string[]> = {
  '': ['Fais-moi le relevé du mois', 'Mets un rendez-vous demain à 15 h', 'Que dois-je faire aujourd’hui ?'], calendrier: ['Mets un rendez-vous demain à 15 h', 'Qu’est-ce qui arrive cette semaine ?', 'Exporte mon calendrier en Excel'], argent: ['Fais-moi le relevé du mois', 'Qui me doit de l’argent ?', 'Exporte mes mouvements en Excel'], taches: ['Que dois-je faire en premier ?', 'Exporte mes tâches en Excel', 'Ajoute une tâche : '], contacts: ['Exporte mes contacts en Excel', 'Qui dois-je relancer ?'], devis: ['Prépare un devis pour ', 'Exporte mes devis en Excel'], documents: ['Quels documents expirent bientôt ?'], mail: ['Quels mails attendent une réponse ?', 'Rédige une relance polie'], societes: ['Exporte mes sociétés en Excel'], surveillance: ['Mes sites marchent ?'], flux: ['Comment récupérer des événements ?', 'Quels événements arrivent ce mois-ci ?', 'Lis cette page : '],
}
/** YAK, présent sur toutes les pages : un bouton, un panneau, et il sait quelle page est ouverte */
/** Le bouton flotte sur la page : c'est une goutte de verre */
function Drop({ hid, at, onClick }: { hid: boolean; at: RefObject<HTMLButtonElement | null>; onClick(): void }) { const l = useLens(at, 3); return <button ref={at} className={hid ? 'yakbtn hid' : 'yakbtn'} style={l.style} aria-label="Parler à YAK" title={`Parler à YAK (${TOUCHE} J)`} onClick={onClick}>{l.lens}<img src={LOGO} alt="" width="40" height="40" /><span>Demander à YAK</span></button> }
export function Dock() {
  const { data, route, project, go, own } = useApp(), [page, id, sub] = route.split('/'), p = page === 'projet' ? project(id) : undefined, mine = p && !p.by ? p : undefined, l = agentsOf(data).filter(a => !a.off), [open, setOpen] = useState(() => { try { return sessionStorage.getItem('yak-chat') === '1' } catch { return false } }), [who, setWho] = useState('a-yak'), box = useRef<HTMLElement>(null), btn = useRef<HTMLButtonElement>(null)
  const set = (v: boolean) => { setOpen(v); try { sessionStorage.setItem('yak-chat', v ? '1' : '') } catch { /* choix gardé pour cette visite */ } requestAnimationFrame(() => v ? box.current?.querySelector('textarea')?.focus() : btn.current?.focus()) }
  useEffect(() => { const k = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'j') { e.preventDefault(); set(!open) } }; addEventListener('keydown', k); return () => removeEventListener('keydown', k) }, [open])
  // Le bouton s'efface quand on descend dans la page, et revient dès qu'on remonte
  const [hid, setHid] = useState(false); useEffect(() => { let y = scrollY; setHid(false); const f = () => { const d = scrollY - y; if (Math.abs(d) < 12) return; setHid(d > 0 && scrollY > 80); y = scrollY }; addEventListener('scroll', f, { passive: true }); return () => removeEventListener('scroll', f) }, [route])
  // Les pages Agents et Expert ont déjà leur conversation en grand
  if (page === 'chat' || page === 'agents' || page === 'projet' && sub === 'assistant') return null
  if (!open) return <Drop hid={hid} at={btn} onClick={() => set(true)} />
  const ag = who === 'expert' && mine ? expertOf(mine, own) : l.find(a => a.id === who) ?? l[0]; if (!ag) return null
  const title = <span className="dockwho"><img src={LOGO} alt="" width="30" height="30" /><Select className="slim" aria-label="À qui parler" value={who === 'expert' && mine ? 'expert' : ag.id} onChange={e => setWho(e.target.value)}>{l.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}{mine && <option value="expert">Expert {mine.name}</option>}</Select></span>
  return <aside ref={box} className="yakdock" aria-label="Conversation avec YAK" onKeyDown={e => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) set(false) }}>
    <span className="dockx"><button className="icon" aria-label="Ouvrir en grand" title="Ouvrir en grand" onClick={() => { set(false); go('chat') }}><Maximize2 size={17} /></button><button className="icon" aria-label="Fermer la conversation" title="Fermer (Échap)" onClick={() => set(false)}><X size={19} /></button></span>
    <ChatPanel key={ag.id} agent={ag} project={who === 'expert' ? mine : undefined} dock={title} page={p ? `Dossier ${p.name}, page ${PAGES[(sub ?? 'apercu') as Page] ?? sub}` : `Page ${page}`} ideas={p ? [`Fais le point sur ${p.name}`, `Mets un rendez-vous ${p.name} demain à 15 h`, `Exporte les tâches de ${p.name} en Excel`] : IDEAS[page] ?? IDEAS['']} /></aside>
}
