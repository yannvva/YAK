import { useState } from 'react'
import { Bug, Copy, Play, Plus, TriangleAlert } from 'lucide-react'
import { newId, useApp } from '../ctx'
import { Board } from '../parts'
import { Empty, Segment, Tag, type Forms } from '../ui'
import { useCopy } from './Vault'
import { ghOf } from './Code'
import { ago } from '../lib/logic'
import { STATES, type Item, type Project } from '../types'

export const GRAVE: Record<string, [string, string]> = { haut: ['Bloquant', 'bad'], moyen: ['Gênant', 'warn0'], bas: ['Mineur', ''] }
/** Lignes d'erreur d'un journal, sans doublon ni valeur sensible */
export function errorsOf(log: string[]) {
  const seen = new Set<string>()
  return log.flatMap((l, i) => { const t = l.trim(); if (!/\b(error|erreur|exception|failed|failure|fatal|unhandled|ERR!|ENOENT|EADDRINUSE|TypeError|ReferenceError|SyntaxError)\b/i.test(t) || /\b0 errors?\b/i.test(t)) return []; const k = t.replace(/\d+/g, '#').slice(0, 120); if (seen.has(k)) return []; seen.add(k); return [{ title: t.replace(/^\[?\d{1,2}:\d{2}(:\d{2})?[^\]\s]*\]?\s*/, '').slice(0, 160), body: hide(log.slice(Math.max(0, i - 2), i + 14).join('\n')) }] }).slice(0, 8)
}
export const hide = (s: string) => s.replace(/\b(sk|rk|pk|ghp|gho|github_pat|xox[abp]|AIza|sb_secret|whsec)[-_][\w-]{8,}|\bAIza[\w-]{20,}|\beyJ[\w-]+\.[\w-]+\.[\w-]+/g, '[clé masquée]').replace(/((?:password|passwd|secret|token|api_?key)["']?\s*[=:]\s*["']?)[^\s"',]+/gi, '$1[masqué]').replace(/(\w+:\/\/[^:/\s]+:)[^@\s]+@/g, '$1[masqué]@')
export function BugsPage({ p, forms, onCode }: { p: Project; forms: Forms; onCode(): void }) {
  const { data, patch, save } = useApp(), copy = useCopy(), l = data.items.filter(i => i.type === 'bug' && i.projectId === p.id), open = l.filter(i => i.state !== 'corrige'), [all, setAll] = useState('board'), gh = ghOf(data.sync, p)?.github?.issues?.filter(i => !l.some(b => b.url === i.url)) ?? []
  const move = (b: Item, state: string) => patch('items', b.id, { state, doneAt: state === 'corrige' ? new Date().toISOString() : undefined }, `Bug : ${STATES.bug[state].toLowerCase()}`)
  const list = open.map(b => `- [ ] ${b.title}${b.level === 'haut' ? ' (bloquant)' : ''}${b.note ? `\n  ${b.note.replace(/\n/g, '\n  ')}` : ''}${b.body ? `\n  \`\`\`\n  ${b.body.slice(0, 1200).replace(/\n/g, '\n  ')}\n  \`\`\`` : ''}`).join('\n')
  return <><section className="card figures"><div><span>À corriger</span><b>{open.length}</b></div><div><span>Bloquants</span><b className={open.some(b => b.level === 'haut') ? 'err' : ''}>{open.filter(b => b.level === 'haut').length}</b></div><div><span>À vérifier</span><b>{l.filter(b => b.state === 'verif').length}</b></div><div><span>Corrigés</span><b>{l.length - open.length}</b></div></section>
    <div className="tools gap"><Segment label="Affichage" value={all} onChange={setAll} options={{ board: 'Tableau', log: 'Journaux' }} /><span className="btns"><button className="btn ghost" disabled={!open.length} onClick={() => copy(`# Bugs à corriger : ${p.name}\n\n${list}\n`, 'Liste des bugs')}><Copy size={16} />Copier pour corriger</button>{p.local && <button className="btn ghost" onClick={onCode}><Play size={16} />Lancer le projet</button>}<button className="btn" onClick={() => forms.add('bug', { projectId: p.id })}><Plus size={17} />Noter un bug</button></span></div>
    {all === 'board' ? l.length ? <Board columns={Object.entries(STATES.bug).map(([key, label]) => ({ key, label }))} rows={[...l].sort((a, b) => ['haut', 'moyen', 'bas'].indexOf(a.level ?? 'moyen') - ['haut', 'moyen', 'bas'].indexOf(b.level ?? 'moyen') || b.createdAt.localeCompare(a.createdAt))} colOf={b => b.state} nameOf={b => b.title} onOpen={b => forms.edit('bug', b)} onMove={move} add={state => forms.add('bug', { projectId: p.id, state })} card={b => <>{b.note && <p className="clamp">{b.note}</p>}<div className="meta"><span className={'pill ' + GRAVE[b.level ?? 'moyen'][1]}>{GRAVE[b.level ?? 'moyen'][0]}</span>{b.version && <span>{b.version}</span>}{b.body && <span>avec journal</span>}<time>{ago(b.createdAt)}</time></div></>} /> : <Empty>Note ici ce qui ne marche pas, avec le message d’erreur. La liste t’attend quand tu lances le projet.</Empty>
      : l.some(b => b.body) ? l.filter(b => b.body).map(b => <details key={b.id} className="card loged" open={b.state !== 'corrige'}><summary><b>{b.title}</b><span className="pill">{STATES.bug[b.state]}</span></summary><pre className="logbox" tabIndex={0}>{b.body}</pre><button className="link" onClick={() => copy(b.body!, 'Journal')}><Copy size={15} aria-hidden />Copier</button></details>) : <Empty>Aucun journal. Quand un projet lancé d’ici affiche une erreur, YAK propose d’en garder les lignes.</Empty>}
    {gh.length > 0 && <><div className="tools gap"><h2>Signalés sur GitHub</h2></div><ul className="rows">{gh.map(i => <li key={i.n}><TriangleAlert size={18} aria-hidden /><span className="main"><a href={i.url} target="_blank" rel="noopener noreferrer">{i.title}</a><small>#{i.n} par {i.by}, {ago(i.at)}</small></span><button className="btn ghost sm" onClick={() => save('items', { id: newId(), type: 'bug', projectId: p.id, title: i.title, state: 'ouvert', level: 'moyen', url: i.url, from: 'github', createdAt: new Date().toISOString() }, 'Bug noté')}>Suivre ici</button></li>)}</ul></>}</>
}
/** Tous les bugs ouverts, sur le Dashboard */
export function BugList({ max = 6, pid }: { max?: number; pid?: string }) {
  const { data, go } = useApp(), l = data.items.filter(i => i.type === 'bug' && i.state !== 'corrige' && (!pid || i.projectId === pid)).sort((a, b) => ['haut', 'moyen', 'bas'].indexOf(a.level ?? 'moyen') - ['haut', 'moyen', 'bas'].indexOf(b.level ?? 'moyen'))
  return l.length ? <ul className="mini">{l.slice(0, max).map(b => <li key={b.id}><Bug size={17} aria-hidden /><button className="grow" onClick={() => go(b.projectId ? `projet/${b.projectId}/bugs` : 'accueil')}>{b.title}</button>{!pid && <Tag id={b.projectId} />}<span className={'pill ' + GRAVE[b.level ?? 'moyen'][1]}>{GRAVE[b.level ?? 'moyen'][0]}</span></li>)}</ul> : <p className="quiet">Aucun bug ouvert.</p>
}
/** Erreurs vues au lancement, à garder d'un clic */
export function CatchErrors({ p, log }: { p: Project; log: string[] }) {
  const { data, save } = useApp(), found = errorsOf(log).filter(e => !data.items.some(i => i.type === 'bug' && i.projectId === p.id && i.title === e.title && i.state !== 'corrige')), open = data.items.filter(i => i.type === 'bug' && i.projectId === p.id && i.state !== 'corrige')
  const { patch } = useApp()
  return <>{found.length > 0 && <div className="catch"><b>{found.length} erreur{found.length > 1 ? 's' : ''} dans le journal</b><ul className="mini">{found.map(e => <li key={e.title}><TriangleAlert size={17} className="warnc" aria-hidden /><span className="grow">{e.title}</span><button className="btn ghost sm" onClick={() => save('items', { id: newId(), type: 'bug', projectId: p.id, title: e.title, body: e.body, state: 'ouvert', level: 'moyen', env: 'dev', from: 'journal', createdAt: new Date().toISOString() }, 'Bug noté')}>Noter</button></li>)}</ul></div>}
    {open.length > 0 && <div className="catch"><b>À corriger pendant que le projet tourne</b><ul className="mini">{open.slice(0, 6).map(b => <li key={b.id}><Bug size={17} aria-hidden /><span className="grow">{b.title}{b.note && <small>{b.note.slice(0, 120)}</small>}</span><span className={'pill ' + GRAVE[b.level ?? 'moyen'][1]}>{GRAVE[b.level ?? 'moyen'][0]}</span><button className="btn ghost sm" onClick={() => patch('items', b.id, { state: 'verif' }, 'Bug : à vérifier')}>Corrigé, à vérifier</button></li>)}</ul></div>}</>
}
