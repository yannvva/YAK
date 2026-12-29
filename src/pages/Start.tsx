import { useState } from 'react'
import { ArrowRight, Check, X } from 'lucide-react'
import { useApp } from '../ctx'
import { googleId } from '../lib/google'

/** Par où commencer : une étape à la fois, la suivante est toujours visible */
export function Start() {
  const { data, go, team, view, demo } = useApp(), [off, setOff] = useState(() => { try { return localStorage.getItem('yak-depart') === 'non' } catch { return false } }), hide = () => { setOff(true); try { localStorage.setItem('yak-depart', 'non') } catch { /* masqué pour cette visite */ } }
  if (off || demo || view || team?.me.role === 'invite') return null
  const noUrl = data.projects.filter(p => !p.by && !p.url && p.kind !== 'btp'), l: [string, string, boolean, string][] = [
    ['Crée ton coffre', 'Un seul mot de passe à retenir, il protège tous les autres', data.meta.length > 0, 'coffre'],
    ['Relie ton IA', 'Colle ta clé, YAK peut alors rédiger et analyser', data.ai.length > 0 || data.secrets.some(s => s.id === 'cx-claude'), 'ia'],
    ['Donne l’adresse de tes sites', noUrl.length ? `Il manque ${noUrl.slice(0, 3).map(p => p.name).join(', ')}` : 'YAK les surveille', noUrl.length === 0, noUrl.length ? `projet/${noUrl[0].id}` : 'accueil'],
    ['Range un premier accès', 'Une adresse, un identifiant, un mot de passe', data.secrets.some(s => !s.id.startsWith('cx-')), 'coffre'],
    ['Relie Google Drive', 'Pour récupérer les dossiers de tes projets', !!googleId(), 'connexions'],
    ['Relie une boîte mail', 'YAK trie et prépare les réponses', data.secrets.some(s => s.type === 'mail'), 'mail'],
  ], n = l.filter(x => x[2]).length, next = l.find(x => !x[2]); if (!next) return null
  return <section className="card startc" aria-label="Pour commencer"><header><h2>Pour commencer</h2><span className="quiet">{n} sur {l.length}</span><button className="icon" aria-label="Masquer ce guide" title="Masquer ce guide" onClick={hide}><X size={17} /></button></header><div className="meter" role="progressbar" aria-label="Étapes faites" aria-valuemin={0} aria-valuemax={l.length} aria-valuenow={n}><i style={{ width: `${Math.max(3, n / l.length * 100)}%` }} /></div>
    <div className="snext"><div className="grow"><b>{next[0]}</b><small>{next[1]}</small></div><button className="btn" onClick={() => go(next[3])}>Commencer<ArrowRight size={16} aria-hidden /></button></div>
    <ul>{l.filter(x => x !== next).map(x => <li key={x[0]} className={x[2] ? 'ok' : ''}><button disabled={x[2]} onClick={() => go(x[3])}><span className="cxn" aria-hidden>{x[2] && <Check size={13} />}</span>{x[0]}</button></li>)}</ul></section>
}
