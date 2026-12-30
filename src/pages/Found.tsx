import { useEffect, useState } from 'react'
import { Building2, ExternalLink, Landmark, Users } from 'lucide-react'
import { newId, useApp } from '../ctx'
import { Modal, ProjectSelect, Segment } from '../ui'
import { Select } from '../select'
import { findCompany, notices, type Found, type Notice } from '../lib/company'
import { dossierOf, planOf } from '../lib/dossier'
import { hostOf, safeUrl } from '../lib/logic'
import { KINDS, type Company, type Kind } from '../types'

const eur = (n: number) => n.toLocaleString('fr-FR', { style: 'currency', currency: 'EUR', notation: Math.abs(n) >= 1e6 ? 'compact' : 'standard', maximumFractionDigits: Math.abs(n) >= 1e6 ? 1 : 0 }), day = (s: string) => s.slice(0, 10).split('-').reverse().join('/')
/** Dirigeants, chiffres publiés et annonces légales, lus au moment où on ouvre */
export function PublicInfo({ siren, found, onNotices }: { siren: string; found?: Found; onNotices?(x: { capital?: string; rcs?: string }): void }) {
  const { demo } = useApp(), [f, setF] = useState(found), [n, setN] = useState<{ list: Notice[]; total: number } | null>(null), [err, setErr] = useState(''), [all, setAll] = useState(false)
  useEffect(() => { let ok = true; if (demo) return; if (!found) findCompany(siren).then(l => ok && setF(l.find(x => x.siren === siren)), () => {}); notices(siren).then(x => { if (ok) { setN(x); onNotices?.(x) } }, e => ok && setErr((e as Error).message)); return () => { ok = false } }, [siren])
  if (demo) return <p className="quiet">Les informations publiques se lisent dans ta version installée.</p>
  return <div className="pubinfo">
    {!!f?.money?.length && <section><h3><Landmark size={16} aria-hidden />Chiffres publiés</h3><dl className="facts">{f.money.slice(0, 2).map(m => <div key={m.year}><dt>{m.year}</dt><dd>{[m.ca !== undefined && `${eur(m.ca)} de chiffre d’affaires`, m.net !== undefined && `${eur(m.net)} de résultat`].filter(Boolean).join(', ')}</dd></div>)}</dl></section>}
    {!!f?.heads?.length && <section><h3><Users size={16} aria-hidden />Direction</h3><ul className="mini">{f.heads.slice(0, all ? 12 : 4).map((h, i) => <li key={i}><span className="grow">{h.name}<small>{h.role}</small></span></li>)}</ul></section>}
    <section><h3><Building2 size={16} aria-hidden />Annonces légales</h3>{err ? <p className="quiet">{err}</p> : !n ? <p className="quiet" role="status">Lecture du journal officiel…</p> : n.list.length ? <ul className="mini">{n.list.slice(0, all ? 20 : 3).map(x => <li key={x.url}><a className="grow" href={safeUrl(x.url)} target="_blank" rel="noopener noreferrer">{x.what}<small>{[day(x.at), x.detail].filter(Boolean).join(', ')}</small></a><ExternalLink size={15} aria-hidden /></li>)}</ul> : <p className="quiet">Aucune annonce publiée.</p>}</section>
    {((n?.list.length ?? 0) > 3 || (f?.heads?.length ?? 0) > 4) && <button type="button" className="link" onClick={() => setAll(!all)}>{all ? 'Moins' : `Tout voir${n && n.total > 3 ? ` (${n.total} annonces)` : ''}`}</button>}</div>
}
/** Une société trouvée : on vérifie, puis la fiche et le dossier sont créés ensemble */
export function FoundModal({ found: f, onClose, onDone }: { found: Found; onClose(): void; onDone?(): void }) {
  const { data, apply, go, project } = useApp(), known = data.companies.find(c => c.siren === f.siren), linked = known && data.projects.find(p => p.companyId === known.id), [mode, setMode] = useState(linked ? 'rien' : 'nouveau'), [p, setP] = useState(() => planOf(f)), [site, setSite] = useState(f.web ? hostOf(f.web) : ''), [err, setErr] = useState(''), [more, setMore] = useState<{ capital?: string; rcs?: string }>({})
  const save = () => {
    const url = site.trim() ? safeUrl(site) : undefined; if (site.trim() && !url) return setErr('Adresse du site non reconnue, par exemple monsite.fr'); if (!f.name && !p.name.trim()) return setErr('Écris le nom : le registre ne le montre pas'); if (mode === 'nouveau' && !p.name.trim()) return setErr('Donne un nom au dossier'); if (mode === 'relier' && !p.into) return setErr('Choisis le projet à relier'); if (mode === 'nouveau' && data.projects.some(x => x.name.toLowerCase() === p.name.trim().toLowerCase())) return setErr('Un projet porte déjà ce nom : relie-le, ou change le nom')
    const r = dossierOf(f.name ? f : { ...f, name: p.name.trim() }, { ...p, ...more, url, name: mode === 'nouveau' ? p.name : '', into: mode === 'relier' ? p.into : undefined, start: mode === 'nouveau' && p.start }, data, newId, new Date().toISOString())
    if (r.list.length) apply(r.list as never, mode === 'nouveau' ? `Dossier ${p.name.trim()} créé` : known ? 'Projet relié' : `${f.name || p.name} ajoutée`); onDone?.(); onClose(); if (r.projectId) go(`projet/${r.projectId}/${mode === 'nouveau' ? '' : 'societe'}`.replace(/\/$/, ''))
  }
  const rows = [['SIREN', f.siren.replace(/(\d{3})(?=\d)/g, '$1 ')], ['Forme', f.legal], ['Siège', f.address], ['Dirigeant', f.manager], ['Activité', [f.activity, f.naf].filter(Boolean).join(', ')], ['Créée le', f.created && day(f.created)], ['Capital', more.capital], ['RCS', more.rcs], ['Effectif', f.staff], ['Établissements', f.sites && f.sites > 1 ? String(f.sites) : undefined], ['Labels', f.marks?.join(', ')]].filter(r => r[1]) as [string, string][]
  return <Modal wide icon={Building2} title={f.name || 'Entreprise trouvée'} sub={known ? 'Déjà dans tes sociétés' : 'Vérifie, puis crée la fiche et le dossier'} onClose={onClose}><div className="body foundbox">
    {f.closed && <p className="err">Cette société est indiquée comme fermée au registre.</p>}{f.hidden && <p className="warn">La personne a choisi de masquer son nom au registre public. Écris-le toi-même.</p>}
    <dl className="facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>
    <section className="makebox"><h3>Dossier dans YAK</h3><Segment label="Que faire du dossier" value={mode} onChange={v => { setMode(v); setErr('') }} options={{ nouveau: 'Nouveau dossier', ...(data.projects.length && { relier: 'Relier à un projet' }), rien: known ? 'Ne rien créer' : 'La fiche seulement' }} />
      {mode === 'nouveau' ? <div className="cols"><div className="field"><label htmlFor="fn">Nom du dossier</label><input id="fn" value={p.name} onChange={e => { setP({ ...p, name: e.target.value }); setErr('') }} /></div><div className="field"><label htmlFor="fk">Type</label><Select id="fk" value={p.kind} onChange={e => setP({ ...p, kind: e.target.value as Kind })}>{Object.entries(KINDS).map(([k, x]) => <option key={k} value={k}>{x.label}</option>)}</Select></div><div className="field"><label htmlFor="fu">Site web</label><input id="fu" inputMode="url" placeholder="Facultatif, monsite.fr" value={site} onChange={e => { setSite(e.target.value); setErr('') }} /></div></div> : mode === 'relier' ? <div className="field"><span className="lab">Projet</span><ProjectSelect value={p.into ?? ''} onChange={v => setP({ ...p, into: v || undefined })} none="Choisir un projet" />{p.into && project(p.into)?.companyId && <small>Remplace la société actuelle de ce projet.</small>}</div> : !f.name && <div className="field"><label htmlFor="fn">Nom</label><input id="fn" value={p.name} onChange={e => setP({ ...p, name: e.target.value })} /></div>}
      {f.manager && !(mode === 'rien' && known) && <label className="switch"><input type="checkbox" role="switch" checked={!!p.boss} onChange={e => setP({ ...p, boss: e.target.checked })} />Ajouter {f.manager} à mes contacts</label>}
      {mode === 'nouveau' && <label className="switch"><input type="checkbox" role="switch" checked={!!p.start} onChange={e => setP({ ...p, start: e.target.checked })} />Préparer les premières tâches</label>}</section>
    <PublicInfo siren={f.siren} found={f} onNotices={setMore} />
    {err && <p className="err" role="alert">{err}</p>}<footer><button className="btn ghost" onClick={onClose}>{mode === 'rien' && known ? 'Fermer' : 'Annuler'}</button>{!(mode === 'rien' && known) && <button className="btn" onClick={save}>{mode === 'nouveau' ? 'Créer le dossier' : mode === 'relier' ? 'Relier' : 'Ajouter la fiche'}</button>}</footer></div></Modal>
}
/** Fiche déjà enregistrée, remise sous la forme d'une recherche pour créer son dossier */
export const asFound = (c: Company): Found => ({ ...c, siren: c.siren ?? '' })
