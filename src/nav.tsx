import { TOUCHE } from './lib/poste'
import { useEffect, useMemo, useState } from 'react'
import { Keyboard } from 'lucide-react'
import { useApp } from './ctx'
import { Modal, useMedia } from './ui'
import { PLACES } from './lib/wise'
import { PAGES, type Data, type Page, type Project } from './types'
import { Select } from './select'

const KEY = 'yak-recents'
export const recents = (): string[] => { try { const l = JSON.parse(sessionStorage.getItem(KEY) ?? '[]'); return Array.isArray(l) ? l.filter(x => typeof x === 'string') : [] } catch { return [] } }
/** Garde les dernières pages vues, pour cette visite seulement */
export function useRecents(route: string) { useEffect(() => { try { sessionStorage.setItem(KEY, JSON.stringify([route, ...recents().filter(x => x !== route)].slice(0, 9))) } catch { /* visite sans mémoire */ } }, [route]) }
/** Nom lisible d'une adresse, ou rien si elle n'existe plus */
export function titleOf(r: string, d: Data): { title: string; sub?: string; p?: Project } | null {
  const [a, b, c] = r.split('/'); if (a === 'projet') { const p = d.projects.find(x => x.id === b); return p ? { title: c && c !== 'apercu' && PAGES[c as Page] ? PAGES[c as Page] : p.name, sub: c && c !== 'apercu' ? p.name : 'Dossier', p } : null }
  const x = PLACES.find(y => y[0] === r) ?? PLACES.find(y => y[0] === a); return x ? { title: x[2] } : null
}
/** D'un dossier vers la page générale, et de la page générale vers un dossier, sans repasser par le menu */
export function Jump({ page, id, sub }: { page: string; id?: string; sub?: string }) {
  const { data, go, access, view } = useApp(), small = useMedia('(max-width:620px)'), inside = page === 'projet', cur = inside ? (sub ?? 'apercu') as Page : PLACES.find(x => x[0] === page && x[1])?.[1], all = inside ? PLACES.find(x => x[1] === cur && x[0] && !x[0].includes('/')) : undefined
  const l = useMemo(() => [...data.projects].filter(p => !cur || cur === 'apercu' || (access(p.id).pages?.includes(cur) ?? true)).sort((a, b) => a.name.localeCompare(b.name)), [data.projects, cur]); if (view || !cur || l.length < (inside ? 2 : 1)) return null
  return <div className="jump"><Select className="slim" aria-label={inside ? 'Changer de projet, même page' : 'Voir cette page dans un projet'} value={inside ? id ?? '' : ''} onChange={e => { if (e.target.value === '*' && all) go(all[0]); else if (e.target.value && e.target.value !== id) go(`projet/${e.target.value}${cur === 'apercu' ? '' : '/' + cur}`) }}>{!inside && <option value="">{small ? 'Projet' : 'Ouvrir dans un projet'}</option>}{all && !data.projects.find(p => p.id === id)?.by && <option value="*">Tous les projets</option>}{l.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</Select></div>
}
/** Raccourcis « g puis une lettre », comme dans les outils professionnels */
const KEYS: [string, string, string][] = [['d', 'dashboard', 'Dashboard'], ['p', 'accueil', 'Projets'], ['t', 'taches', 'Tâches'], ['c', 'calendrier', 'Calendrier'], ['a', 'argent', 'Argent'], ['m', 'mail', 'Mail'], ['j', 'chat', 'Chat'], ['k', 'coffre', 'Accès et clés'], ['r', 'reseaux', 'Réseaux sociaux'], ['o', 'contacts', 'Contacts'], ['v', 'devis', 'Devis et factures'], ['f', 'documents', 'Documents'], ['i', 'ia', 'Intelligence IA'], ['e', 'flux', 'Automatisations'], ['s', 'surveillance', 'Surveillance'], ['h', 'historique', 'Historique']]
export function Shortcuts({ ok, onFind, onCreate }: { ok(r: string): boolean; onFind(): void; onCreate(): void }) {
  const { go } = useApp(), [help, setHelp] = useState(false), [wait, setWait] = useState(false)
  useEffect(() => {
    let g = false, t = 0; const off = () => { g = false; setWait(false); clearTimeout(t) }
    const k = (e: KeyboardEvent) => {
      const x = e.target as HTMLElement; if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented || x.closest?.('input,textarea,select,[contenteditable],[role=combobox],[role=listbox]') || document.querySelector('dialog[open]')) return off()
      const key = e.key.toLowerCase()
      if (g) { const h = KEYS.find(y => y[0] === key); off(); if (h && ok(h[1])) { e.preventDefault(); go(h[1]) } return }
      if (key === 'g') { g = true; setWait(true); t = window.setTimeout(off, 1600) } else if (key === '/') { e.preventDefault(); onFind() } else if (key === 'n') { e.preventDefault(); onCreate() } else if (key === '?') { e.preventDefault(); setHelp(true) }
    }
    const show = () => setHelp(true); addEventListener('keydown', k); addEventListener('yak-raccourcis', show); return () => { clearTimeout(t); removeEventListener('keydown', k); removeEventListener('yak-raccourcis', show) }
  }, [ok, go, onFind, onCreate])
  const Row = ({ k, l }: { k: string[]; l: string }) => <li><span className="grow">{l}</span>{k.map((x, i) => <kbd key={i}>{x}</kbd>)}</li>
  return <>{wait && <p className="gwait" role="status">Aller à… puis une lettre : d Dashboard, p Projets, t Tâches, a Argent. « ? » pour tout voir</p>}{help && <Modal wide icon={Keyboard} title="Raccourcis clavier" sub="Pour circuler sans la souris" onClose={() => setHelp(false)}><div className="body keysl"><section><h3>Partout</h3><ul className="mini"><Row k={[TOUCHE, 'K']} l="Chercher, ouvrir, demander" /><Row k={[TOUCHE, 'J']} l="Parler à YAK" /><Row k={[TOUCHE, 'B']} l="Masquer ou afficher le menu" /><Row k={['N']} l="Créer" /><Row k={['/']} l="Chercher" /><Row k={['Alt', '←']} l="Page précédente, au même endroit" /></ul></section><section><h3>Dans Mail</h3><ul className="mini"><Row k={['J']} l="Message suivant" /><Row k={['K']} l="Message précédent" /><Row k={['R']} l="Répondre" /><Row k={['E']} l="Archiver" /><Row k={['U']} l="Remettre en non lu" /></ul></section><section><h3>Aller à une page</h3><ul className="mini">{KEYS.filter(x => ok(x[1])).map(x => <Row key={x[0]} k={['G', x[0].toUpperCase()]} l={x[2]} />)}</ul></section></div></Modal>}</>
}
