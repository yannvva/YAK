import { useEffect, useRef, useState } from 'react'
import { ExternalLink, Image as Photo, RefreshCw } from 'lucide-react'
import { useApp } from '../ctx'
import { IconBtn, Modal } from '../ui'
import { ago, safeUrl } from '../lib/logic'
import { local, localToken } from '../lib/local'
import type { Project } from '../types'

type Shot = { at?: string; url?: string; here?: boolean; title?: string; data?: string; /** projet arrêté */ off?: boolean; none?: boolean; err?: string }
const kept = new Map<string, Shot>(), DEMO = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 800"><rect width="1280" height="800" fill="#fff7f0"/><rect width="1280" height="72" fill="#d6336c"/><rect x="64" y="130" width="560" height="52" rx="10" fill="#1b1b1f"/><rect x="64" y="206" width="420" height="22" rx="8" fill="#8a8a93"/><g fill="#ffd8a8"><rect x="64" y="300" width="270" height="330" rx="22"/><rect x="358" y="300" width="270" height="330" rx="22"/><rect x="652" y="300" width="270" height="330" rx="22"/><rect x="946" y="300" width="270" height="330" rx="22"/></g></svg>')
const where = (s: Shot) => { try { return new URL(s.url!).host } catch { return '' } }
/** La page du projet, telle qu'elle s'affiche : celle de cet ordinateur si elle tourne, sinon le site */
export function Apercu({ p }: { p: Project }) {
  const { demo } = useApp(), key = p.local || p.id, [s, setS] = useState<Shot | null>(demo ? { data: DEMO, at: new Date().toISOString(), url: p.url ?? 'https://exemple.fr' } : kept.get(key) ?? null), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [big, setBig] = useState(false), live = useRef(true)
  const read = async (fresh = false) => { if (demo || p.by || !localToken() || !p.local && !safeUrl(p.url)) return; setBusy(true); setErr(''); try { const r = await local<Shot>('apercu', { id: p.id, path: p.local, url: safeUrl(p.url), fresh }); kept.set(key, r); if (live.current) { setS(r); setErr(r.err ?? '') } } catch (e) { if (live.current) setErr((e as Error).message) } finally { if (live.current) setBusy(false) } }
  useEffect(() => { live.current = true; void read(); return () => { live.current = false } }, [key, p.url]); if (!s && !busy && !err || s?.none && !s.off && !busy) return null
  if (!s?.data) return <div className="shot wait"><div role={err ? 'alert' : 'status'}>{busy ? 'Photo de la page…' : err || 'Projet arrêté. Lance-le pour voir sa page ici.'}</div>{!busy && <p><span /><IconBtn icon={RefreshCw} label="Prendre la photo" onClick={() => void read(true)} /></p>}</div>
  return <div className="shot"><button type="button" onClick={() => setBig(true)} aria-label={`Agrandir l’aperçu de ${p.name}`}><img src={s.data} alt={`Page d’accueil de ${p.name}`} /></button><p title={err || undefined}><Photo size={14} aria-hidden /><span>{where(s)}, {busy ? 'mise à jour…' : `vu ${ago(s.at!)}`}{s.off ? ', arrêté' : err ? ', photo ratée' : ''}</span><IconBtn icon={RefreshCw} label="Reprendre la photo" disabled={busy} onClick={() => void read(true)} /></p>
    {big && <Modal wide icon={Photo} title={s.title || p.name} sub={`${where(s)}, ${new Date(s.at!).toLocaleString('fr-FR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}`} onClose={() => setBig(false)}><div className="body shotbig"><img src={s.data} alt={`Page d’accueil de ${p.name}, en grand`} /></div><footer>{!s.off && <a className="btn" href={s.here ? s.url : safeUrl(s.url)} target="_blank" rel="noopener noreferrer"><ExternalLink size={16} aria-hidden />Ouvrir la page</a>}</footer></Modal>}</div>
}
