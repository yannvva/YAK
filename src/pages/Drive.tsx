import { useEffect, useState } from 'react'
import { Bot, ChevronRight, FileSpreadsheet, FileText, Folder, FolderPlus, Image, Paperclip, Search, type LucideIcon } from 'lucide-react'
import { newId, useApp } from '../ctx'
import { AppIcon } from '../parts'
import { Empty, IconBtn, Modal, ProjectSelect, Segment } from '../ui'
import { driveList, driveText, readable, type Hit } from '../lib/drive'
import { readFile } from '../lib/office'
import { driveId, driveUrl, FOLDER } from '../lib/services'
import { ago, safeUrl } from '../lib/logic'

// Accès en mémoire seulement : Google le retire au bout d'une heure
const pass: { names?: { v: string; at: number }; content?: { v: string; at: number } } = {}
const ok = (x?: { at: number }) => !!x && Date.now() - x.at < 50 * 60_000
export function useDrive() {
  const { store } = useApp()
  return { open: () => ok(pass.names) || ok(pass.content), async token(content?: boolean) {
    if (ok(pass.content)) return pass.content!.v; if (!content && ok(pass.names)) return pass.names!.v
    if (!store.driveToken) throw new Error('La connexion à Drive marche dans ta version installée.')
    try { const v = await store.driveToken(content); pass[content ? 'content' : 'names'] = { v, at: Date.now() }; return v } catch (e) { const c = (e as { code?: string }).code ?? ''; throw new Error(/popup-closed|cancelled/.test(c) ? 'Connexion annulée.' : `Google n’a pas donné l’accès (${c || (e as Error).message}).`) }
  }, forget() { pass.names = pass.content = undefined } }
}
const day = (n: number) => new Date(Date.now() - n * 864e5).toISOString(), SAMPLE: Hit[] = [{ id: 'x1', name: 'Appels d’offres', mimeType: FOLDER, modifiedTime: day(2) }, { id: 'x2', name: 'Factures', mimeType: FOLDER, modifiedTime: day(5) }, { id: 'x3', name: 'Photos produits', mimeType: FOLDER, modifiedTime: day(9) }, { id: 'x4', name: 'Tableau de suivi Amazon.xlsx', mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', modifiedTime: day(1) }, { id: 'x5', name: 'Cahier des charges Plele', mimeType: 'application/vnd.google-apps.document', modifiedTime: day(12) }]
const icon = (h: Hit): LucideIcon => h.mimeType === FOLDER ? Folder : /sheet|csv/.test(h.mimeType) ? FileSpreadsheet : h.mimeType.startsWith('image/') ? Image : FileText
export function DrivePage() {
  const { data, demo, save, patch, toast, setAttach, go } = useApp(), d = useDrive(), [view, setView] = useState('dossiers'), [path, setPath] = useState<{ id: string; name: string }[]>([]), [q, setQ] = useState(''), [asked, setAsked] = useState(''), [l, setL] = useState<Hit[] | null>(demo ? SAMPLE : null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [link, setLink] = useState<Hit | null>(null), roots = data.projects.filter(p => driveId(p.drive))
  async function load(o: { path?: typeof path; search?: string; view?: string } = {}) {
    const p = o.path ?? path, s = o.search ?? asked, v = o.view ?? view; setPath(p); setAsked(s); setView(v); setErr(''); if (demo) return setL(SAMPLE.filter(h => (!s || h.name.toLowerCase().includes(s.toLowerCase())) && (p.length === 0 || !!s) && (v !== 'recents' || h.mimeType !== FOLDER)))
    setBusy(true); try { setL(await driveList(await d.token(), s ? { search: s } : v === 'recents' ? { recent: true } : { folder: p.at(-1)?.id })) } catch (e) { const m = (e as Error).message; if (m === 'expired') { d.forget(); setL(null); setErr('L’accès a expiré, reconnecte Google Drive.') } else setErr(m) } finally { setBusy(false) }
  }
  useEffect(() => { if (!demo && d.open()) load() }, [])
  async function give(h: Hit) { if (demo) return toast('Marche dans ta version installée'); setBusy(true); try { const r = await driveText(h, await d.token(true)), text = 'text' in r ? r.text : (await readFile(new File([r.blob], h.mimeType.includes('sheet') ? 'a.xlsx' : 'a.docx'))).text; setAttach({ title: h.name, text: text.slice(0, 24_000), ask: 'Résume ce document et dis ce que je dois en faire.' }); const p = roots.find(x => h.parents?.includes(driveId(x.drive)!) || path.some(y => y.id === driveId(x.drive))); go(p ? `projet/${p.id}/assistant` : 'agents') } catch (e) { toast((e as Error).message, true) } finally { setBusy(false) } }
  return <><header className="page"><div><h1>Google Drive</h1><p className="lead">Lecture seule. YAK ne modifie et ne supprime rien.</p></div>{l && <Segment label="Vue" value={view} onChange={v => load({ view: v, search: '', path: [] })} options={{ dossiers: 'Mon Drive', recents: 'Récents' }} />}</header>
    {roots.length > 0 && <div className="chips gapb">{roots.map(p => <button className="chip" key={p.id} onClick={() => load({ path: [{ id: driveId(p.drive)!, name: p.name }], view: 'dossiers', search: '' })}><AppIcon p={p} size={20} />{p.name}</button>)}</div>}
    {err && <p className="err" role="alert">{err}</p>}
    {!l ? <Empty action={<button className="btn" disabled={busy} onClick={() => load()}>{busy ? 'Connexion…' : 'Connecter Google Drive'}</button>}>Parcours et cherche tous tes fichiers, rattache-les à un projet, donne un document à lire à un agent. Google te demande ton accord, valable une heure.</Empty> : <><form className="msearch card" onSubmit={e => { e.preventDefault(); load({ search: q.trim() }) }}><Search size={16} aria-hidden /><input type="search" aria-label="Chercher dans Drive" placeholder="Chercher un fichier dans tout Drive" value={q} onChange={e => { setQ(e.target.value); if (!e.target.value && asked) load({ search: '' }) }} /><button className="btn sm" disabled={!q.trim()}>Chercher</button></form>
      {(path.length > 0 || asked) && <nav className="crumbs" aria-label="Dossiers">{asked ? <span>Résultats pour « {asked} »</span> : <><button onClick={() => load({ path: [] })}>Mon Drive</button>{path.map((x, i) => <span key={x.id}><ChevronRight size={15} aria-hidden /><button onClick={() => load({ path: path.slice(0, i + 1) })}>{x.name}</button></span>)}</>}</nav>}
      {busy ? <Empty>Lecture…</Empty> : l.length ? <ul className="rows">{l.map(h => { const I = icon(h), dir = h.mimeType === FOLDER; return <li key={h.id}><span className="sicon"><I size={18} aria-hidden /></span>{dir ? <button className="main link2" onClick={() => load({ path: [...path, { id: h.id, name: h.name }], search: '', view: 'dossiers' })}>{h.name}</button> : <span className="main"><a href={safeUrl(h.webViewLink)} target="_blank" rel="noopener noreferrer">{h.name}</a></span>}{h.modifiedTime && <time>{ago(h.modifiedTime)}</time>}<span className="acts">{!dir && readable(h) && <IconBtn icon={Bot} label={'Donner à un agent : ' + h.name} onClick={() => give(h)} />}<IconBtn icon={dir ? FolderPlus : Paperclip} label={(dir ? 'Associer à un projet : ' : 'Ajouter aux fichiers d’un projet : ') + h.name} onClick={() => setLink(h)} /></span></li> })}</ul> : <Empty>{asked ? 'Aucun fichier à ce nom.' : 'Ce dossier est vide.'}</Empty>}</>}
    {link && <Modal title={link.mimeType === FOLDER ? 'Associer ce dossier' : 'Ajouter aux fichiers'} sub={link.name} icon={icon(link)} onClose={() => setLink(null)}><div className="body tight"><ProjectSelect value="" none="Choisir un projet" onChange={id => { const p = data.projects.find(x => x.id === id); if (!p) return; if (link.mimeType === FOLDER) patch('projects', p.id, { drive: driveUrl(link.id) }, 'Dossier Drive associé'); else save('docs', { id: newId(), title: link.name, category: 'Drive', url: safeUrl(link.webViewLink) ?? `https://drive.google.com/open?id=${link.id}`, projectId: p.id, createdAt: new Date().toISOString() }, 'Document ajouté'); setLink(null) }} /></div></Modal>}</>
}
