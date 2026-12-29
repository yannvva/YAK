import { useEffect, useRef, useState } from 'react'
import { Cloud, FolderPlus, HardDrive, RefreshCw } from 'lucide-react'
import { newId, useApp } from '../ctx'
import { Modal } from '../ui'
import { driveFolder, driveList, type Hit } from '../lib/drive'
import { googleId } from '../lib/google'
import { dirFor, rankFolders, SUBS, type Found } from '../lib/sort'
import { driveId, driveUrl, FOLDER } from '../lib/services'
import { ago, safeUrl } from '../lib/logic'
import { useDrive } from './Drive'
import type { Project } from '../types'

const MAX = 400, urlOf = (h: Hit) => safeUrl(h.webViewLink) ?? `https://drive.google.com/open?id=${h.id}`
/** Lit un dossier et ses sous-dossiers, au plus 400 fichiers et 4 niveaux */
export async function walk(token: string, start: { id: string; path: string[] }[], say: (n: number) => void): Promise<{ files: Found[]; cut: boolean }> {
  const files: Found[] = [], todo = [...start], seen = new Set<string>(); let cut = false
  while (todo.length) { const d = todo.shift()!; if (seen.has(d.id)) continue; seen.add(d.id); for (const h of await driveList(token, { folder: d.id })) { if (h.mimeType === FOLDER) { if (d.path.length < 4) todo.push({ id: h.id, path: [...d.path, h.name] }); else cut = true } else if (files.length < MAX) files.push({ h, path: d.path }); else { cut = true; todo.length = 0; break } } say(files.length) }
  return { files, cut }
}
const H = (id: string, name: string): Hit => ({ id, name, mimeType: 'application/pdf', modifiedTime: new Date().toISOString() }), DEMO: Found[] = [{ h: H('dz1', 'Facture tissu décembre.pdf'), path: ['Facture'] }, { h: H('dz2', 'Contrat transporteur.pdf'), path: [] }, { h: H('dz3', 'Photo kit brun.jpg'), path: ['Photos produits'] }]
/** Aperçu avant ajout : rien n'entre dans YAK sans ton accord */
export function TakeModal({ l, cut, p, onClose }: { l: Found[]; cut?: boolean; p?: Project; onClose(): void }) {
  const { apply } = useApp(), groups = [...new Set(l.map(dirFor))].sort((a, b) => a.localeCompare(b)), [off, setOff] = useState<string[]>([]), take = l.filter(x => !off.includes(dirFor(x))), s = take.length > 1 ? 's' : ''
  return <Modal icon={HardDrive} title={`${l.length} fichier${l.length > 1 ? 's' : ''} à ajouter`} sub={p ? `Dans les fichiers de ${p.name}` : 'Dans tes documents'} onClose={onClose}><div className="body impbox"><p className="quiet">Les fichiers restent dans Drive, YAK garde le lien. Décoche ce que tu ne veux pas.</p><ul className="mini takel">{groups.map(g => { const x = l.filter(y => dirFor(y) === g); return <li key={g}><label className="grow"><input type="checkbox" checked={!off.includes(g)} onChange={() => setOff(o => o.includes(g) ? o.filter(y => y !== g) : [...o, g])} /><span><b>{g}</b><small>{x.length} fichier{x.length > 1 ? 's' : ''} : {x.slice(0, 3).map(y => y.h.name).join(', ')}{x.length > 3 && '…'}</small></span></label></li> })}</ul>{cut && <p className="quiet">Ce dossier est très gros : YAK s’arrête à {MAX} fichiers. Prends un sous-dossier pour la suite.</p>}
    <footer><button className="btn ghost" onClick={onClose}>Annuler</button><button className="btn" disabled={!take.length} onClick={() => { const at = new Date().toISOString(); apply(take.map(x => ({ c: 'docs' as const, item: { id: newId(), title: x.h.name, category: dirFor(x), url: urlOf(x.h), projectId: p?.id, createdAt: at } })), `${take.length} fichier${s} ajouté${s}`); onClose() }}>Ajouter {take.length} fichier{s}</button></footer></div></Modal>
}
/** Le Drive du projet en une ligne : connecter, trouver le dossier, récupérer les nouveautés */
export function DriveBar({ p, onBrowse }: { p: Project; onBrowse(): void }) {
  const { data, demo, patch, toast, go } = useApp(), d = useDrive(), id = driveId(p.drive), [open, setOpen] = useState(demo || d.open()), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [near, setNear] = useState<Hit[] | null>(null), [got, setGot] = useState<{ files: Found[]; cut: boolean } | null>(null), live = useRef(true)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  const run = async (say: string, f: (t: string) => Promise<void>) => { setBusy(say); setErr(''); try { const t = demo ? '' : await d.token(); setOpen(true); await f(t) } catch (e) { const m = (e as Error).message; if (m === 'expired') { d.forget(); setOpen(false); setErr('L’accès a expiré au bout d’une heure. Reconnecte Drive.') } else if (!/annulée/.test(m)) setErr(m) } finally { if (live.current) setBusy('') } }
  const look = (t: string) => demo ? Promise.resolve(setNear([{ id: 'exempleexempleexempleexemple2', name: p.name, mimeType: FOLDER, modifiedTime: new Date(Date.now() - 2 * 864e5).toISOString() }])) : driveList(t, { search: p.name }).then(l => setNear(rankFolders(l.filter(h => h.mimeType === FOLDER), p.name)))
  const fresh = (l: Found[]) => { const have = new Set(data.docs.filter(x => x.projectId === p.id).map(x => x.url)); return l.filter(x => !have.has(urlOf(x.h))) }
  const pull = (folder = id) => run('Lecture du dossier…', async t => { const r = demo ? { files: DEMO, cut: false } : await walk(t, [{ id: folder!, path: [] }], n => setBusy(`${n} fichier${n > 1 ? 's' : ''} trouvé${n > 1 ? 's' : ''}…`)), files = fresh(r.files); if (!files.length) return toast(r.files.length ? 'Tout est déjà dans YAK' : 'Ce dossier Drive est vide'); setGot({ files, cut: r.cut }) })
  const use = (h: Hit) => { patch('projects', p.id, { drive: driveUrl(h.id) }, `Dossier « ${h.name} » relié à ${p.name}`); setNear(null); void pull(h.id) }
  const make = () => run('Création du dossier…', async t => { if (demo) return toast('Marche dans ta version installée'); const h = await driveFolder(t, p.name); for (const n of SUBS(p.kind)) await driveFolder(t, n, h.id); patch('projects', p.id, { drive: driveUrl(h.id) }, `Dossier ${p.name} créé dans Drive, avec ses sous-dossiers`); setNear(null) })
  const ready = demo || !!googleId()
  return <section className="card drivebar"><span className="sicon"><HardDrive size={20} aria-hidden /></span><div className="grow"><h2>{id ? 'Google Drive relié' : near ? near.length ? 'Est-ce un de ces dossiers ?' : 'Aucun dossier à ce nom' : 'Récupérer depuis Google Drive'}</h2><p className="quiet">{busy || (id ? 'YAK lit le dossier du projet et ses sous-dossiers, puis te montre ce qui est nouveau.' : near ? near.length ? `YAK a cherché « ${p.name} » dans ton Drive.` : `YAK peut créer « ${p.name} » avec des sous-dossiers déjà prêts.` : ready ? `YAK cherche le dossier « ${p.name} » et range ses fichiers ici.` : 'Drive est installé sur cet ordinateur ? Clique sur « Importer un dossier » et choisis-le, sans rien relier. Sinon, relie Google une fois.')}</p>{err && <p className="err" role="alert">{err}</p>}
    {near && !id && <div className="chips">{near.map(h => <button key={h.id} className="chip" disabled={!!busy} onClick={() => use(h)}><FolderPlus size={15} aria-hidden />{h.name}{h.modifiedTime && <small>{ago(h.modifiedTime)}</small>}</button>)}</div>}</div>
    <span className="btns">{!ready ? <button className="btn" onClick={() => go('connexions')}>Relier Google</button> : id ? <><button className="btn ghost" onClick={onBrowse}>Voir le dossier</button><button className="btn" disabled={!!busy} onClick={() => pull()}><RefreshCw size={16} />Récupérer les nouveautés</button></> : near ? <><button className="btn ghost" onClick={onBrowse}>Choisir moi-même</button><button className={near.length ? 'btn ghost' : 'btn'} disabled={!!busy} onClick={make}><FolderPlus size={16} />Créer le dossier</button></> : <button className="btn" disabled={!!busy} onClick={() => run('Recherche…', look)}><Cloud size={17} />{open ? 'Trouver le dossier' : 'Connecter Drive'}</button>}</span>
    {got && <TakeModal l={got.files} cut={got.cut} p={p} onClose={() => setGot(null)} />}</section>
}
