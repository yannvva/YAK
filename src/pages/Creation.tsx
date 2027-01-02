import { LANCER } from '../lib/poste'
import { useEffect, useRef, useState } from 'react'
import { ArrowRight, Check, FolderPlus, Loader, Minus, TriangleAlert } from 'lucide-react'
import { newId, useApp } from '../ctx'
import { useOps } from '../ops'
import { AppIcon } from '../parts'
import { Modal } from '../ui'
import { localToken } from '../lib/local'
import { findCompany } from '../lib/company'
import { dossierOf } from '../lib/dossier'
import { hostOf, safeUrl } from '../lib/logic'
import { basesOf } from '../lib/bases'
import type { Data } from '../types'

type State = 'attend' | 'encours' | 'fait' | 'manque' | 'erreur'
type Step = { k: string; name: string; s: State; say?: string }
const START: Step[] = [{ k: 'cree', name: 'Dossier créé', s: 'fait' }, { k: 'lire', name: 'Lecture du site', s: 'attend' }, { k: 'test', name: 'Test du site', s: 'attend' }, { k: 'societe', name: 'Société au registre', s: 'attend' }]
const failed = (t: string) => t.split('**Pas fait**\n- ')[1]?.split('\n- ')[0]?.replace(/^[^:]{2,60} : /, '')
/** Un dossier qui se remplit sous tes yeux : chaque étape dit ce qu'elle a trouvé, ou ce qui manque */
export function Creation({ id, onClose }: { id: string; onClose(): void }) {
  const { data, project, go, apply, patch, demo } = useApp(), ops = useOps(), live = useRef<Data>(data), on = useRef(true), once = useRef(''), p = project(id), [l, setL] = useState(START), [url, setUrl] = useState(''), [bad, setBad] = useState(''); live.current = data
  const set = (k: string, s: State, say?: string) => { if (on.current) setL(x => x.map(y => y.k === k ? { ...y, s, say } : y)) }, now = () => live.current.projects.find(x => x.id === id)
  useEffect(() => { on.current = true; return () => { on.current = false } }, [])
  useEffect(() => { if (!p?.url || once.current === p.url) return; once.current = p.url; (async () => {
    if (demo) { for (const k of ['lire', 'test', 'societe']) set(k, 'manque', 'Marche dans ta version installée'); return }
    set('lire', 'encours'); let ok = false
    if (!localToken()) set('lire', 'erreur', 'Ouvre YAK avec « ' + LANCER + ' » pour lire un site')
    else { const why = failed(await ops.run('lire', [id]).catch(e => `**Pas fait**\n- ${(e as Error).message}`)); ok = !why; await new Promise(r => setTimeout(r, 300)); const s = now()?.seen; set('lire', why ? 'erreur' : 'fait', why ?? ([s?.title && `« ${s.title.slice(0, 70)} »`, s?.missing.length ? `il manque ${s.missing.length} élément${s.missing.length > 1 ? 's' : ''} sur le site` : ''].filter(Boolean).join(', ') || 'Site lu')) }
    set('test', 'encours'); await ops.run('site', [id]).catch(() => ''); await new Promise(r => setTimeout(r, 300)); const c = live.current.checks.find(x => x.id === id); set('test', c ? c.ok ? 'fait' : 'erreur' : 'manque', c ? c.ok ? `En ligne${c.ms ? `, réponse en ${c.ms} ms` : ''}` : c.error || 'Le site ne répond pas' : 'Pas encore testé')
    const q = now(), siren = q?.seen?.facts.find(f => f.k === 'SIREN')?.v
    if (q?.companyId) return set('societe', 'fait', live.current.companies.find(x => x.id === q.companyId)?.name)
    if (!ok || !siren) return set('societe', 'manque', ok ? 'Aucun SIREN dans les mentions légales du site' : 'Site non lu : SIREN inconnu')
    set('societe', 'encours'); try { const f = (await findCompany(siren)).find(x => x.siren === siren); if (!f?.name) return set('societe', 'manque', `SIREN ${siren} lu, fiche masquée au registre`); const r = dossierOf(f, { name: q!.name, kind: q!.kind ?? 'site', into: id }, live.current, newId, new Date().toISOString()); apply(r.list as never, `${f.name} reliée au dossier`); set('societe', 'fait', f.name) } catch (e) { set('societe', 'erreur', (e as Error).message) }
  })() }, [p?.url])
  if (!p) return null
  const run = !!p.url && l.some(x => x.s === 'encours' || x.s === 'attend'), done = l.filter(x => x.s !== 'attend' && x.s !== 'encours').length, open = (to = '') => { onClose(); go(`projet/${id}${to}`) }
  const next: [string, string, boolean][] = [['societe', 'Ajouter la société', !p.companyId], ['base', 'Relier la base de données', !basesOf(data).some(b => b.projectId === id)], ['code', 'Relier le dépôt GitHub', !p.repo], ['acces', 'Ranger les accès', !data.secrets.some(s => s.projectId === id)], ['reseaux', 'Ajouter les réseaux sociaux', !data.items.some(i => i.type === 'reseau' && i.projectId === id)]], left = next.filter(x => x[2])
  return <Modal icon={FolderPlus} title={p.name} sub={p.url ? run ? 'YAK remplit le dossier' : 'Le dossier est prêt' : 'Le dossier est créé'} onClose={onClose}><div className="body making">
    <div className="mkhead"><AppIcon p={p} size={52} /><div className="grow"><b>{p.name}</b><small>{p.description || hostOf(p.url) || 'Sans adresse pour l’instant'}</small></div></div>
    {p.url ? <><div className="meter" role="progressbar" aria-label="Avancement" aria-valuemin={0} aria-valuemax={l.length} aria-valuenow={done}><i style={{ width: `${done / l.length * 100}%` }} /></div>
      <ol className="mksteps" aria-live="polite">{l.map(x => <li key={x.k} className={x.s}><span className="mkdot">{x.s === 'encours' ? <Loader size={15} className="spin" aria-hidden /> : x.s === 'fait' ? <Check size={15} aria-hidden /> : x.s === 'erreur' ? <TriangleAlert size={14} aria-hidden /> : x.s === 'manque' ? <Minus size={15} aria-hidden /> : null}</span><span className="grow"><b>{x.name}</b><small>{x.s === 'encours' ? ops.step || 'En cours' : x.s === 'attend' ? 'En attente' : x.say ?? (x.k === 'cree' ? 'Visible dans tes projets' : '')}</small></span></li>)}</ol></>
      : <form className="field" onSubmit={e => { e.preventDefault(); const u = safeUrl(url); if (!u) return setBad('Écris une adresse, par exemple monsite.fr'); setBad(''); patch('projects', id, { url: u }) }}><label htmlFor="mku">Adresse du site</label><div className="with"><input id="mku" inputMode="url" placeholder="monsite.fr" value={url} onChange={e => setUrl(e.target.value)} aria-invalid={!!bad} /><button className="btn">Remplir le dossier</button></div>{bad ? <p className="err" role="alert">{bad}</p> : <small>YAK lit le site et complète la description, les contacts, les réseaux et la société.</small>}</form>}
    {!run && left.length > 0 && <div className="mknext"><h3>À compléter ensuite</h3><div className="chips">{left.map(([to, t]) => <button key={to} type="button" className="chip" onClick={() => open('/' + to)}>{t}</button>)}</div></div>}
    </div><footer><button type="button" className="btn ghost" onClick={onClose}>{run ? 'Continuer en arrière-plan' : 'Fermer'}</button><button type="button" className="btn" onClick={() => open()}>Ouvrir le dossier<ArrowRight size={16} aria-hidden /></button></footer></Modal>
}
