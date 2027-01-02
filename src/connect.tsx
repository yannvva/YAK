import { LANCER } from './lib/poste'
import { lazy, Suspense, useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { KeyRound, ExternalLink, LogIn } from 'lucide-react'
import { useApp } from './ctx'
import { Confirm, Modal } from './ui'
import { UnlockModal } from './pages/Unlock'
import { seal, unseal } from './lib/vault'
import { measure, parseRepo, readRepo, TOKEN_URL, whoAmI } from './lib/github'
import { local, localToken } from './lib/local'
import { isClaudeKey } from './lib/agents'
import { addDays, safeUrl, today } from './lib/logic'
import type { Project } from './types'

/** Jetons des services reliés, rangés dans le coffre sous un identifiant fixe */
export const CX = { github: 'cx-github', pagespeed: 'cx-pagespeed', claude: 'cx-claude' } as const
const STALE = 10 * 60_000
const DEMO = 'GitHub et les mesures marchent dans ta version installée. Ici, ce sont des exemples.'

function useToken(which: keyof typeof CX) {
  const { data, vault } = useApp(), s = data.secrets.find(x => x.id === CX[which])
  return { exists: !!s, locked: !!s && !vault, read: async () => s && vault ? (await unseal(vault, s)).password : undefined }
}
export function useGithub() {
  const { data, store, demo, toast } = useApp(), t = useToken('github'), [busy, setBusy] = useState<Record<string, boolean>>({})
  async function sync(p: Project, quiet?: boolean) {
    const repo = parseRepo(p.repo)
    if (!repo) return
    if (demo) { if (!quiet) toast(DEMO); return }
    setBusy(b => ({ ...b, [p.id]: true }))
    const base = { id: 'gh-' + p.id, projectId: p.id, at: new Date().toISOString() }
    try { await store.save('sync', { ...base, github: await readRepo(repo, await t.read()) }) }
    catch (e) { if (!quiet) toast((e as Error).message, true); if (navigator.onLine) { const old = data.sync.find(x => x.id === base.id); store.save('sync', { ...base, at: old?.github ? old.at : base.at, github: old?.github, error: (e as Error).message }).catch(() => {}) } }
    finally { setBusy(b => ({ ...b, [p.id]: false })) }
  }
  return { ...t, busy, sync, demo }
}
/** Relit GitHub à l'ouverture de la page si la dernière lecture a plus de 10 minutes */
export function useFresh(projects: Project[]) {
  const { data, demo } = useApp(), g = useGithub(), tried = useRef(new Set<string>())
  useEffect(() => {
    if (demo || g.locked) return
    const old = projects.filter(p => { const s = data.sync.find(x => x.id === 'gh-' + p.id); return parseRepo(p.repo) && !tried.current.has(p.id + p.repo) && (!s || s.github?.repo.toLowerCase() !== parseRepo(p.repo)!.toLowerCase() || Date.now() - +new Date(s.at) > STALE) })
    old.forEach(p => tried.current.add(p.id + p.repo))
    ;(async () => { for (const p of old) await g.sync(p, true) })()
  }, [g.locked, projects.map(p => p.id + p.repo).join()])
  return g
}
/** Mesure d'un site, sans message : pour les mises à jour d'ensemble */
export function useMeasure0() { const { store } = useApp(), t = useToken('pagespeed'); return async (p: Project) => { const url = safeUrl(p.url); if (!url) return; if (t.locked) throw new Error('ouvre le coffre'); await store.save('sync', { id: 'ps-' + p.id, projectId: p.id, at: new Date().toISOString(), scores: await measure(url, await t.read()) }) } }
export function useMeasure(p: Project) {
  const { store, demo, toast } = useApp(), t = useToken('pagespeed'), [busy, setBusy] = useState(false)
  return { busy, async run() {
    const url = safeUrl(p.url)
    if (demo) return toast(DEMO)
    if (!url) return
    if (t.locked) return toast('Ouvre le coffre : ta clé PageSpeed y est rangée', true)
    setBusy(true)
    try { await store.save('sync', { id: 'ps-' + p.id, projectId: p.id, at: new Date().toISOString(), scores: await measure(url, await t.read()) }) } catch (e) { toast((e as Error).message, true) } finally { setBusy(false) }
  } }
}

/** Ouvre d'abord le coffre s'il est fermé ou à créer, puis la fenêtre voulue */
export function Gate({ children, onClose }: { children: ReactNode; onClose(): void }) { const { vault } = useApp(), was = useRef(false); if (vault) was.current = true; return vault || was.current ? <>{children}</> : <UnlockModal onClose={() => { if (!was.current) onClose() }} /> }
const KeyDoor = lazy(() => import('./pages/KeyDoor').then(m => ({ default: m.KeyDoor })))
/** Reprend le compte GitHub de cet ordinateur ; Git ouvre la page de connexion si besoin */
function GitHubSign({ onKey }: { onKey(k: string): void }) {
  const { demo } = useApp(), [busy, setBusy] = useState(false), [err, setErr] = useState('')
  const go = async () => { if (demo) return setErr('Marche dans ta version installée'); if (!localToken()) return setErr('Ouvre YAK avec « ' + LANCER + ' » pour cette connexion.'); setErr(''); setBusy(true); try { onKey((await local<{ key: string }>('compte/github')).key) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) } }
  return <div className="kdoor"><div className="btns"><button type="button" className="btn" disabled={busy} onClick={go}><LogIn size={16} aria-hidden />{busy ? 'Regarde la fenêtre de GitHub…' : 'Se connecter avec GitHub'}</button></div><p className="quiet">YAK reprend le compte GitHub de Git sur cet ordinateur, ou ouvre sa page de connexion. Cet accès permet aussi d’écrire ; YAK ne fait que lire. Pour un accès limité à la lecture, crée plutôt un jeton :</p>{err && <p className="err" role="alert">{err}</p>}</div>
}
export function TokenForm({ which, start = '', onClose }: { which: keyof typeof CX; start?: string; onClose(): void }) {
  const { vault, save, toast } = useApp(), [v, setV] = useState(start), [err, setErr] = useState(''), [busy, setBusy] = useState(false), gh = which === 'github', cl = which === 'claude', NAME = { github: 'GitHub', pagespeed: 'PageSpeed', claude: 'Claude' }[which]
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr('')
    const k = v.trim()
    if (gh && !/^(github_pat_|gh[a-z]_)\w+$/.test(k)) return setErr('Un jeton GitHub commence par github_pat_')
    if (cl && !isClaudeKey(k)) return setErr('Une clé Claude API commence par sk-ant-')
    if (!gh && !cl && !/^AIza[\w-]{20,}$/.test(k)) return setErr('Une clé Google commence par AIza')
    if (!vault) return setErr('Le coffre s’est refermé')
    setBusy(true)
    try {
      const who = gh ? await whoAmI(k) : ''
      save('secrets', { id: CX[which], type: 'api', label: 'Connexion ' + NAME, ...(gh && !/^gho_/.test(k) && { expires: addDays(today(), 90) }), ...await seal(vault, CX[which], { password: k, login: who }), createdAt: new Date().toISOString() })
      toast(gh ? `GitHub relié au compte ${who}` : NAME + ' relié'); onClose()
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  return <Modal guard icon={KeyRound} title={'Relier ' + NAME} sub={gh ? 'Tes dépôts, en lecture seule' : cl ? 'Rédaction et analyse par tes agents' : 'Vitesse de tes sites, facultatif'} onClose={onClose}><form onSubmit={submit} noValidate>
    <Suspense fallback={null}>{gh ? <GitHubSign onKey={k => { setV(k); setErr('') }} /> : cl ? <KeyDoor host="platform.claude.com" name="Claude" page="https://platform.claude.com/settings/keys" match={/^sk-ant-[\w-]{20,}$/} onKey={setV} /> : <KeyDoor host="google.com" name="Google" page="https://console.cloud.google.com/apis/credentials" match={/^AIza[\w-]{20,}$/} onKey={setV} />}</Suspense>
    {gh ? <><ol className="steps"><li><a className="link" href={TOKEN_URL} target="_blank" rel="noopener noreferrer">Ouvre cette page GitHub <ExternalLink size={15} aria-hidden /></a>. Les droits sont déjà réglés sur la lecture seule.</li><li>Dans « Repository access », choisis tous tes dépôts ou seulement certains.</li><li>Crée le jeton, puis colle-le ici.</li></ol><p className="quiet">Il est valable 90 jours. YAK te préviendra avant la fin.</p></>
      : cl ? <ol className="steps"><li><a className="link" href="https://platform.claude.com/settings/keys" target="_blank" rel="noopener noreferrer">Crée une clé dans la console Claude <ExternalLink size={15} aria-hidden /></a>, réservée à YAK.</li><li>Fixe une limite de dépense mensuelle dans la console.</li><li>Colle la clé ici : elle est chiffrée dans ton coffre.</li></ol>
      : <ol className="steps"><li><a className="link" href="https://console.cloud.google.com/apis/credentials" target="_blank" rel="noopener noreferrer">Crée une clé dans Google Cloud <ExternalLink size={15} aria-hidden /></a>.</li><li>Limite-la à « PageSpeed Insights API », puis colle-la ici. Sans clé, Google limite le nombre de mesures.</li></ol>}
    <div className="field"><label htmlFor="tok">{gh ? 'Jeton GitHub' : cl ? 'Clé Claude API' : 'Clé Google'}</label><input id="tok" type="password" className="pw" autoComplete="off" value={v} onChange={e => { setV(e.target.value); setErr('') }} /><small>Testée, puis chiffrée dans ton coffre.</small></div>
    {err && <p className="err" role="alert">{err}</p>}<footer><button type="button" className="btn ghost" onClick={onClose}>Annuler</button><button className="btn" disabled={!v || busy}>{busy ? 'Vérification…' : 'Relier'}</button></footer></form></Modal>
}
export function ConnectButton({ which, label }: { which: keyof typeof CX; label?: string }) {
  const { vault, demo, toast, remove } = useApp(), t = useToken(which), [step, setStep] = useState<'' | 'unlock' | 'token' | 'off'>('')
  useEffect(() => { if (step === 'unlock' && vault) setStep('token') }, [vault, step])
  const start = () => demo ? toast(DEMO) : setStep(vault ? 'token' : 'unlock')
  return <>{t.exists ? <span className="btns"><button className="btn ghost" onClick={start}>Changer</button><button className="link red" onClick={() => setStep('off')}>Déconnecter</button></span> : <button className="btn" onClick={start}>{label ?? 'Relier'}</button>}
    {step === 'unlock' && !vault && <UnlockModal onClose={() => setStep(s => s === 'unlock' ? '' : s)} />}{step === 'token' && <TokenForm which={which} onClose={() => setStep('')} />}
    {step === 'off' && <Confirm title="Déconnecter ?" text={which === 'github' ? 'YAK oublie le jeton. Supprime-le aussi sur GitHub, dans Settings, Developer settings.' : 'YAK oublie la clé. Supprime-la aussi chez le fournisseur.'} action="Déconnecter" onYes={() => remove([['secrets', CX[which]]], 'Déconnecté')} onClose={() => setStep('')} />}</>
}
