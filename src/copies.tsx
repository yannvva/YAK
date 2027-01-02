import { lazy, Suspense, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { DatabaseBackup, FolderOpen, History } from 'lucide-react'
import { useApp } from './ctx'
import { Modal } from './ui'
import { readBackup, SAVED, whyNot, type Backup } from './lib/backup'
import { local, localToken } from './lib/local'
import { ago, landed } from './lib/logic'
import type { Data } from './types'

export type Copy = { name: string; at: string; n: number; size: number }
type State = { at?: string; n?: number; dir?: string; err?: string; /** fiche qui empêcherait de restaurer */ odd?: string; /** copie bien plus remplie que ce navigateur */ found?: Copy; /** un autre navigateur de cet ordinateur a bien plus de données */ rich?: Copy }
const Restore = lazy(() => import('./pages/Settings').then(m => ({ default: m.Restore }))), LATER = 'yak-ailleurs'
/** Copie cinq fois plus remplie, venue d'ailleurs : ici, il manque sans doute l'essentiel */
export const richer = (l: Copy[], n: number) => [...l].filter(c => c.n > n * 5 + 50).sort((a, b) => b.at.localeCompare(a.at))[0]
let S: State = {}; const subs = new Set<() => void>(), put = (x: State) => { S = { ...S, ...x }; subs.forEach(f => f()) }
export const useCopies = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => S)
const pack = (d: Data) => Object.fromEntries(SAVED.map(c => [c, d[c]])), sizeOf = (d: Data) => SAVED.reduce((n, c) => n + d[c].length, 0)
/** Navigateur neuf : seulement les projets de départ, rien écrit par la personne */
const blank = (d: Data) => SAVED.every(c => c === 'projects' || !d[c].length) && d.projects.length <= 6
/** Envoie une copie au disque. Chaque copie est relue comme si on la restaurait. */
export async function copyNow(d: Data): Promise<void> {
  try { const body = { app: 'yak', data: pack(d) }, r = await local<{ at: string; n: number; dir: string }>('copies/garder', body); const b = readBackup(JSON.stringify(body)); put({ at: r.at, n: r.n, dir: r.dir, err: undefined, odd: !b ? whyNot : b.lost ? `Détail illisible : ${b.lost.slice(0, 2).join(', ')}${b.lost.length > 2 ? `, et ${b.lost.length - 2} autres` : ''}` : undefined }) } catch (e) { put({ err: (e as Error).message }); throw e }
}
/** Garde tes données en double sur le disque : à l'ouverture, puis une minute après chaque changement */
export function CopyKeeper() {
  const { own, demo } = useApp(), now = useRef(own), ready = useRef(false), busy = useRef(false), print = useRef(''); now.current = own
  const go = async () => { if (busy.current || !ready.current || blank(now.current)) return; const p = JSON.stringify(pack(now.current)); if (p === print.current) return; busy.current = true; try { await copyNow(now.current); print.current = p } catch { /* l'état l'affiche ; nouvel essai au prochain changement */ } finally { busy.current = false } }, run = useRef(go); run.current = go
  useEffect(() => {
    if (demo || !localToken()) return; let live = true
    const t = setTimeout(() => void local<{ list: Copy[]; dir: string }>('copies/liste').then(r => { if (!live) return; const top = r.list[0], n = sizeOf(now.current); put({ dir: r.dir, at: top?.at, n: top?.n }); const big = r.list.find(x => x.n > n + 15); if (blank(now.current) && big) return put({ found: big }); const rich = richer(r.list, n); let later = ''; try { later = localStorage.getItem(LATER) ?? '' } catch { /* stockage indisponible */ } if (rich && later !== String(rich.n)) put({ rich }); ready.current = true; void run.current() }, e => put({ err: (e as Error).message })), 6000)
    const again = setInterval(() => void run.current(), 10 * 60_000); return () => { live = false; clearTimeout(t); clearInterval(again) }
  }, [])
  useEffect(() => { const t = setTimeout(() => void run.current(), 60_000); return () => clearTimeout(t) }, SAVED.map(c => own[c]))
  const s = useCopies(); useEffect(() => { if (!s.found) ready.current = ready.current || !!s.at }, [s.found])
  return s.found && !demo ? <Comeback c={s.found} onClose={() => put({ found: undefined })} /> : s.rich && !demo ? <Elsewhere c={s.rich} n={sizeOf(own)} onClose={() => { try { localStorage.setItem(LATER, String(s.rich!.n)) } catch { /* redemandé la prochaine fois */ } put({ rich: undefined }) }} /> : null
}
/** Deux navigateurs, deux YAK : on propose de tout réunir ici. Rien n'est effacé. */
function Elsewhere({ c, n, onClose }: { c: Copy; n: number; onClose(): void }) {
  const [b, setB] = useState<Backup | null>(null), [err, setErr] = useState(''), open = async () => { setErr(''); try { const r = readBackup((await local<{ text: string }>('copies/lire', { name: c.name })).text); if (r) setB(r); else setErr(whyNot) } catch (e) { setErr((e as Error).message) } }
  if (b) return <Suspense fallback={null}><Restore b={b} onClose={onClose} /></Suspense>
  return <Modal icon={History} title="Tes données sont dans un autre navigateur" sub="YAK est ouvert à deux endroits sur cet ordinateur, et chacun a ses propres fiches." onClose={onClose}><div className="body"><p>Ici : <b>{n.toLocaleString('fr-FR')} fiches</b>. Ailleurs : <b>{c.n.toLocaleString('fr-FR')} fiches</b>, copiées {ago(c.at)}.</p><p className="quiet">Tu peux les ramener ici. Ce que tu as ajouté dans ce navigateur reste, sauf une fiche présente des deux côtés : celle de la copie la remplace. Ensuite, garde un seul navigateur pour YAK.</p>{err && <p className="err" role="alert">{err}</p>}</div><footer><button className="btn ghost" onClick={onClose}>Laisser comme ça</button><button className="btn" onClick={() => void open()}>Ramener mes données</button></footer></Modal>
}
/** Ce navigateur est vide, mais une copie existe sur l'ordinateur */
function Comeback({ c, onClose }: { c: Copy; onClose(): void }) {
  const { store, data, toast } = useApp(), [busy, setBusy] = useState(''), [err, setErr] = useState('')
  async function take() {
    setErr(''); setBusy('Lecture de la copie…'); try { const b = readBackup((await local<{ text: string }>('copies/lire', { name: c.name })).text); if (!b) throw new Error(whyNot); let n = 0; const l = b.rows
      for (let i = 0; i < l.length; i += 40) { await landed(l.slice(i, i + 40).map(([k, r]) => store.save(k, r as never))); setBusy(`Reprise : ${n = Math.min(l.length, i + 40)} sur ${l.length}`) }
      // Aucun coffre ici : celui de la copie revient tel quel, il s'ouvrira avec le même mot de passe maître
      if (b.meta && !data.meta.length) { await store.createVault(b.meta); await landed(b.secrets.map(s => store.save('secrets', s))) }
      toast('Tes données sont revenues'); onClose() } catch (e) { setErr((e as Error).message) } finally { setBusy('') } }
  return <Modal icon={History} title="Retrouver tes données ?" sub="Ce navigateur est vide, mais YAK a gardé une copie sur cet ordinateur." onClose={onClose}><div className="body"><p><b>{c.n.toLocaleString('fr-FR')} fiches</b>, copiées {ago(c.at)}. Tes accès reviennent avec, protégés par ton mot de passe maître habituel.</p>{busy && <p className="quiet" role="status">{busy}</p>}{err && <p className="err" role="alert">{err}</p>}</div><footer><button className="btn ghost" disabled={!!busy} onClick={onClose}>Repartir de zéro</button><button className="btn" disabled={!!busy} onClick={() => void take()}>Reprendre mes données</button></footer></Modal>
}
/** Une ligne sous le titre : où sont les données, et de quand date la copie */
export function CopyLine({ onOpen }: { onOpen(): void }) {
  const s = useCopies(), old = !s.at || Date.now() - Date.parse(s.at) > 3 * 864e5
  return <p className="demo" role={s.err ? 'alert' : undefined}>{s.err || s.odd ? <><b className="err">{s.err ? 'Copie automatique impossible.' : 'Copie faite, avec une fiche à vérifier.'}</b> {s.err ?? s.odd} </> : old ? 'Tes données restent sur cet ordinateur. ' : <>Tes données restent sur cet ordinateur, copiées {ago(s.at!)}. </>}<button className="link" onClick={onOpen}>{old && !s.err ? 'Faire une sauvegarde' : 'Voir les copies'}</button></p>
}
/** Réglages : copies gardées, à restaurer ou à retrouver dans le Finder */
export function Copies({ onPick }: { onPick(b: Backup): void }) {
  const { own, demo, toast } = useApp(), s = useCopies(), [l, setL] = useState<Copy[] | null>(null), [busy, setBusy] = useState(''), [all, setAll] = useState(false), linked = !!localToken() && !demo
  const read = () => local<{ list: Copy[]; dir: string }>('copies/liste').then(r => setL(r.list), e => toast((e as Error).message, true)); useEffect(() => { if (linked) void read() }, [s.at]); if (!linked) return null
  const now = async () => { setBusy('now'); try { await copyNow(own); await read(); toast('Copie faite') } catch (e) { toast((e as Error).message, true) } finally { setBusy('') } }, pick = async (c: Copy) => { setBusy(c.name); try { const b = readBackup((await local<{ text: string }>('copies/lire', { name: c.name })).text); if (b) onPick(b); else toast(whyNot, true) } catch (e) { toast((e as Error).message, true) } finally { setBusy('') } }
  return <section className="card set"><h2>Copies automatiques</h2><p>YAK garde tes données en double dans le dossier <b>YAK sauvegardes</b> de cet ordinateur, une minute après chaque changement. Les mots de passe y restent chiffrés.</p>{s.err && <p className="err" role="alert">{s.err}</p>}{s.odd && <p className="err" role="alert">{s.odd}. Corrige ou supprime cette fiche : sans cela, elle serait incomplète après une restauration.</p>}
    {l && (l.length ? <ul className="mini">{l.slice(0, all ? 99 : 5).map((c, i) => <li key={c.name}><DatabaseBackup size={18} aria-hidden /><span className="grow">{new Date(c.at).toLocaleString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}<small>{c.n.toLocaleString('fr-FR')} fiches, {c.size > 1e6 ? `${(c.size / 1e6).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} Mo` : `${Math.max(1, Math.round(c.size / 1000))} Ko`}{i === 0 && ', la plus récente'}</small></span><button className="btn ghost sm" disabled={!!busy} onClick={() => void pick(c)}>Restaurer</button></li>)}</ul> : <p className="quiet">La première copie se fait dans la minute.</p>)}{l && l.length > 5 && !all && <button className="link" onClick={() => setAll(true)}>Voir les {l.length} copies</button>}
    <div className="btns"><button className="btn" disabled={!!busy} onClick={() => void now()}>{busy === 'now' ? 'Copie…' : 'Copier maintenant'}</button>{!!l?.length && <button className="btn ghost" onClick={() => void local('copies/ouvrir').catch(e => toast((e as Error).message, true))}><FolderOpen size={16} aria-hidden />Ouvrir le dossier</button>}</div><p className="quiet">Ces copies protègent d’un navigateur vidé, pas d’un disque en panne. Une fois par mois, prends aussi le « Fichier à ranger ailleurs ».</p></section>
}
