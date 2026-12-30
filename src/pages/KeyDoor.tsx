import { useEffect, useRef, useState } from 'react'
import { ClipboardPaste, Copy, ExternalLink } from 'lucide-react'
import { useApp } from '../ctx'
import { useCopy } from '../bits'
import { Fields, useAccount } from './Direct'

/** Service sans connexion directe : YAK ouvre la bonne page, redonne l'identifiant et le mot de passe, puis reprend la clé copiée */
export function KeyDoor({ host, name, page, match, onKey }: { host: string; name: string; page: string; match: RegExp; onKey(k: string): void }) {
  const { vault, toast } = useApp(), copy = useCopy(), acc = useAccount(host, name, page), [v, setV] = useState<{ login?: string; pass?: string }>({}), [out, setOut] = useState(false), seen = useRef(''), login = v.login ?? acc.login, pass = v.pass || acc.pass
  const grab = async (quiet: boolean) => { try { const t = (await navigator.clipboard.readText()).trim(); if (match.test(t)) { if (t !== seen.current) { seen.current = t; onKey(t); toast(`Clé ${name} reprise`) } } else if (!quiet) toast(`Ce que tu as copié n’est pas une clé ${name}`, true) } catch { if (!quiet) toast('Ton navigateur bloque la lecture. Colle la clé avec Ctrl V.', true) } }
  useEffect(() => { if (!out) return; const f = () => { void grab(true) }; window.addEventListener('focus', f); return () => window.removeEventListener('focus', f) }, [out])
  const open = async () => { window.open(page, '_blank', 'noopener,noreferrer'); setOut(true); if (login) copy(login, 'Identifiant'); if (vault && (v.login !== undefined || v.pass)) await acc.keep(login, v.pass ?? '') }
  return <div className="kdoor"><details open={!!acc.login || undefined}><summary>Mon identifiant {name}</summary><Fields login={login} pass={v.pass ?? ''} saved={!!acc.pass} set={x => setV(o => ({ ...o, ...x }))} /><small className="quiet">{vault ? 'Rangé dans ton coffre, redonné à coller sur leur page.' : 'Ouvre le coffre pour le garder.'}</small></details>
    <div className="btns"><button type="button" className={out ? 'btn ghost' : 'btn'} onClick={open}>{out ? 'Rouvrir' : `Ouvrir ${name}`}<ExternalLink size={15} aria-hidden /></button>{out && pass && <button type="button" className="btn ghost" onClick={() => copy(pass, 'Mot de passe', true)}><Copy size={15} aria-hidden />Mot de passe</button>}{out && <button type="button" className="btn" onClick={() => grab(false)}><ClipboardPaste size={16} aria-hidden />Reprendre la clé copiée</button>}</div>{out && <p className="quiet">Copie la clé là-bas, puis reviens ici : YAK la reprend tout seul.</p>}</div>
}
