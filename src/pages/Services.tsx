import { useEffect, useRef, useState } from 'react'
import { Bot, ChevronDown, ChevronLeft, CodeXml, Database, ExternalLink, FileText, Folder, FolderOpen, Globe, Link as LinkI, LogIn, Rocket, type LucideIcon } from 'lucide-react'
import { useApp } from '../ctx'
import { Card, ServiceIcon } from '../parts'
import { Empty } from '../ui'
import { ago, safeUrl } from '../lib/logic'
import { driveFiles, driveId, driveUrl, FOLDER, launches, supabaseHealth, supabaseLinks, supabaseRef, type DriveFile, type Launch } from '../lib/services'
import type { Project } from '../types'

const ICON: Record<Launch['kind'], LucideIcon> = { site: Globe, admin: LogIn, code: CodeXml, supabase: Database, drive: FolderOpen, link: LinkI }
export function LaunchGrid({ p, onEdit }: { p: Project; onEdit(): void }) {
  const l = launches(p)
  return l.length ? <div className="launch">{l.map((x, i) => { const I = ICON[x.kind]; return <a key={i} href={x.url} target="_blank" rel="noopener noreferrer"><ServiceIcon host={x.kind === 'site' || x.kind === 'admin' ? undefined : new URL(x.url).hostname} icon={I} size={26} /><b>{x.label}</b><small>{x.sub}</small></a> })}</div> : <p className="quiet">Ajoute l’adresse du site, GitHub, Supabase ou Google Drive pour tout ouvrir d’ici. <button className="link" onClick={onEdit}>Configurer</button></p>
}
/** Bouton « Lancer » de l'en-tête : tous les raccourcis du projet */
export function LaunchButton({ p, onEdit, onKeys, onBrief }: { onBrief(): void; p: Project; onEdit(): void; onKeys(): void }) {
  const [open, setOpen] = useState(false), box = useRef<HTMLDivElement>(null)
  useEffect(() => { if (!open) return; const out = (e: PointerEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false) }, esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }; addEventListener('pointerdown', out); addEventListener('keydown', esc); return () => { removeEventListener('pointerdown', out); removeEventListener('keydown', esc) } }, [open])
  return <div className="launcher" ref={box}><button className="btn" aria-expanded={open} onClick={() => setOpen(!open)}><Rocket size={17} aria-hidden />Lancer<ChevronDown size={16} aria-hidden /></button>
    {open && <div className="menu">{launches(p).map((x, i) => { const I = ICON[x.kind]; return <a key={i} href={x.url} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)}><ServiceIcon host={x.kind === 'site' || x.kind === 'admin' ? undefined : new URL(x.url).hostname} icon={I} size={20} /><span>{x.label}<small>{x.sub}</small></span></a> })}<button onClick={() => { setOpen(false); onKeys() }}><LogIn size={19} aria-hidden /><span>Accès et clés<small>Identifiants du projet</small></span></button><button onClick={() => { setOpen(false); onBrief() }}><Bot size={19} aria-hidden /><span>Copier le résumé du projet<small>Pour un assistant IA, sans mot de passe</small></span></button><button onClick={() => { setOpen(false); onEdit() }}><LinkI size={19} aria-hidden /><span>Configurer les raccourcis</span></button></div>}</div>
}

export function SupabaseCard({ p, onEdit, onKeys }: { p: Project; onEdit(): void; onKeys(): void }) {
  const { data, store, demo, toast } = useApp(), [busy, setBusy] = useState(false), ref = supabaseRef(p.supabase), s = data.sync.find(x => x.id === 'sb-' + p.id)?.supabase, at = data.sync.find(x => x.id === 'sb-' + p.id)?.at, own = s?.ref === ref ? s : undefined
  async function test() {
    if (demo) return toast('Le test marche dans ta version installée')
    if (!ref || !p.supabaseKey) return
    setBusy(true)
    const base = { id: 'sb-' + p.id, projectId: p.id, at: new Date().toISOString() }
    try { await store.save('sync', { ...base, supabase: { ref, ok: true, ...await supabaseHealth(ref, p.supabaseKey) } }) } catch (e) { toast((e as Error).message, true); store.save('sync', { ...base, supabase: { ref, ok: false, ms: 0, version: '', error: (e as Error).message } }).catch(() => {}) } finally { setBusy(false) }
  }
  return <Card title="Supabase" span={12} action={ref && p.supabaseKey ? <button className="btn ghost sm" disabled={busy} onClick={test}>{busy ? 'Test en cours…' : 'Tester la connexion'}</button> : undefined}>
    {!ref ? <><p className="quiet">Relie le projet Supabase pour ouvrir ses tables, ses utilisateurs et ses requêtes en un clic.</p><button className="btn ghost" onClick={onEdit}>Relier Supabase</button></> : <>
      <p className="sbline"><code>{ref}</code>{own ? <span className={own.ok ? 'pill good' : 'pill bad'}>{own.ok ? `Répond en ${own.ms} ms` : 'Ne répond pas'}</span> : <span className="pill">{p.supabaseKey ? 'Pas encore testé' : 'Clé publique manquante'}</span>}{own && at && <small>testé {ago(at)}</small>}</p>{own?.error && <p className="err">{own.error}</p>}
      <div className="chips">{supabaseLinks(ref).map(([l, u]) => <a className="chip" key={l} href={u} target="_blank" rel="noopener noreferrer">{l}<ExternalLink size={14} aria-hidden /></a>)}</div>
      <p className="quiet end">Mot de passe de la base et clé secrète : range-les dans <button className="link" onClick={onKeys}>Accès et clés</button>, type Supabase.</p></>}</Card>
}

let token: { value: string; at: number } | null = null // en mémoire seulement, valable moins d'une heure
const SAMPLE: DriveFile[] = [{ id: 'd1', name: 'Exemple : Factures', mimeType: FOLDER }, { id: 'd2', name: 'Exemple : Photos produits', mimeType: FOLDER }, { id: 'd3', name: 'Exemple : Cahier des charges', mimeType: 'application/pdf', modifiedTime: new Date(Date.now() - 2e8).toISOString() }]
export function DrivePanel({ p, onEdit }: { p: Project; onEdit(): void }) {
  const { store, demo } = useApp(), root = driveId(p.drive), [path, setPath] = useState<{ id: string; name: string }[]>([]), [files, setFiles] = useState<DriveFile[] | null>(demo && root ? SAMPLE : null), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const cur = path[path.length - 1]?.id ?? root
  async function load(id: string, ask: boolean) {
    if (demo) { setFiles(path.length || id !== root ? [] : SAMPLE); return }
    setErr('')
    if (!token || Date.now() - token.at > 50 * 60_000) { token = null; if (!ask || !store.driveToken) return; try { token = { value: await store.driveToken(), at: Date.now() } } catch (e) { const c = (e as { code?: string }).code ?? ''; return setErr(/popup-closed|cancelled/.test(c) ? '' : `Google n’a pas donné l’accès (${c || (e as Error).message}).`) } }
    setBusy(true)
    try { setFiles(await driveFiles(id, token.value)) } catch (e) { const m = (e as Error).message; if (m === 'expired') { token = null; setFiles(null); setErr('L’accès à Drive a expiré. Relance l’affichage.') } else setErr(m) } finally { setBusy(false) }
  }
  useEffect(() => { if (root && !demo) { setPath([]); setFiles(null); load(root, false) } }, [root])
  const go = (x: { id: string; name: string }[]) => { setPath(x); if (demo) setFiles(x.length ? [] : SAMPLE); else load(x[x.length - 1]?.id ?? root!, true) }
  return <section className="card drive"><header><h2>Google Drive</h2>{root && <a className="btn ghost sm" href={driveUrl(cur!)} target="_blank" rel="noopener noreferrer"><ExternalLink size={15} aria-hidden />Ouvrir dans Drive</a>}</header>
    {!root ? <><p className="quiet">Associe le dossier Drive de ce projet pour retrouver ses fichiers ici.</p><button className="btn ghost" onClick={onEdit}>Associer un dossier</button></> : <>
      {path.length > 0 && <button className="link" onClick={() => go(path.slice(0, -1))}><ChevronLeft size={18} />{path.length > 1 ? path[path.length - 2].name : 'Dossier du projet'}</button>}
      {err && <p className="err" role="alert">{err}</p>}
      {busy ? <p className="quiet">Lecture du dossier…</p> : files ? files.length ? <ul className="mini">{files.map(f => <li key={f.id}>{f.mimeType === FOLDER ? <><Folder size={19} aria-hidden /><button className="grow" onClick={() => go([...path, { id: f.id, name: f.name }])}>{f.name}</button></> : <><FileText size={19} aria-hidden /><a className="grow" href={safeUrl(f.webViewLink)} target="_blank" rel="noopener noreferrer">{f.name}</a></>}{f.modifiedTime && <time>{ago(f.modifiedTime)}</time>}</li>)}</ul> : <Empty>Ce dossier est vide.</Empty> : <><p className="quiet">YAK lit seulement les noms des fichiers. Google te demandera ton accord.</p><button className="btn ghost" onClick={() => load(root, true)}>Afficher les fichiers</button></>}</>}</section>
}
