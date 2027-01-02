import { LANCER } from '../lib/poste'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowRight, Check, Copy, ExternalLink, Globe, KeyRound, Link2, Loader, Lock, LogIn, Plus, RefreshCw, ShieldCheck } from 'lucide-react'
import { newId, useApp } from '../ctx'
import { Confirm, Modal, ProjectSelect } from '../ui'
import { ServiceIcon } from '../parts'
import { useCopy } from '../bits'
import { useMcp } from '../mcp'
import { useClear } from './Vault'
import { local, localToken } from '../lib/local'
import { seal } from '../lib/vault'
import { SERVICES } from '../lib/access'
import { ago, hostOf, safeUrl } from '../lib/logic'
import { keyOf, MCPS, MORE_MCP, type Conn, type McpService } from '../lib/mcp'
import type { Secret } from '../types'

const brand = (host: string) => function Brand({ size = 20 }: { size?: number | string }) { return <ServiceIcon host={host} icon={Globe} size={Number(size)} /> } as unknown as typeof Globe
/** Identifiant et mot de passe d'un site, gardés chiffrés pour la prochaine fois */
export function useAccount(host: string, name: string, url: string) {
  const { data, vault, save } = useApp(), rows = data.secrets.filter(s => (s.type ?? 'login') === 'login'), clear = useClear(rows), found = rows.find(s => { const h = hostOf(clear[s.id]?.url); return h && host && (h === host || h.endsWith('.' + host)) }), c = found && clear[found.id]
  return { login: c?.login ?? '', pass: c?.password ?? '', async keep(login: string, password: string, projectId?: string) { if (!vault || !login && !password) return; const id = found?.id ?? newId(); save('secrets', { ...found, id, type: 'login', label: found?.label ?? name, projectId: projectId || found?.projectId, ...await seal(vault, id, { ...c, url: c?.url || url, login: login || c?.login || '', password: password || c?.password || '' }), createdAt: found?.createdAt ?? new Date().toISOString() }) } }
}
export const Fields = ({ login, pass, set, saved }: { login: string; pass: string; set(x: { login?: string; pass?: string }): void; saved: boolean }) => <div className="cols"><div className="field"><label htmlFor="dl">Identifiant ou e-mail</label><input id="dl" autoComplete="off" value={login} onChange={e => set({ login: e.target.value })} /></div><div className="field"><label htmlFor="dp">Mot de passe</label><input id="dp" type="password" className="pw" autoComplete="new-password" placeholder={saved ? 'Déjà dans ton coffre' : ''} value={pass} onChange={e => set({ pass: e.target.value })} /></div></div>

/** Se connecter chez le service avec son compte : le lien reste, sans clé à copier */
export function DirectConnect({ s: asked, onKey, onNext, onClose }: { s?: McpService; /** l'autre façon de relier ce service */ onKey?(): void; /** suite proposée une fois relié */ onNext?: [string, () => void]; onClose(): void }) {
  const [chosen, setChosen] = useState<McpService>(), given = asked ?? chosen
  const { demo, toast, vault } = useApp(), m = useMcp(), copy = useCopy(), [url, setUrl] = useState(''), s: McpService = given ?? { key: keyOf(url), name: hostOf(url) || 'ce service', host: hostOf(url), url: url.trim(), what: '', login: url }, acc = useAccount(s.host, s.name, s.login), [v, setV] = useState<{ login?: string; pass?: string }>({}), [step, setStep] = useState<'' | 'ouvre' | 'attend' | 'lit' | 'fini'>(''), [err, setErr] = useState(''), [auth, setAuth] = useState(''), [n, setN] = useState(0), live = useRef(true), run = useRef(0)
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  const login = v.login ?? acc.login, pass = v.pass ?? '', ready = pass || acc.pass
  async function go(e: FormEvent) {
    e.preventDefault(); setErr(''); if (demo) return setErr('La connexion marche dans ta version installée.'); if (!localToken()) return setErr('Ouvre YAK avec « ' + LANCER + ' » : c’est lui qui garde le lien avec tes services.'); if (!safeUrl(s.url)?.startsWith('https:')) return setErr('Colle une adresse qui commence par https://'); if (!vault) return setErr('Le coffre s’est refermé')
    // La fenêtre s'ouvre pendant le clic, sinon le navigateur la bloque
    const me = ++run.current, w = window.open('', 'yak-connexion', 'width=560,height=760'); setStep('ouvre')
    try {
      if (login !== acc.login || pass) await acc.keep(login, pass); const r = await local<{ open?: boolean; conn?: Conn; state?: string; auth?: string }>('mcp/start', { url: s.url }); let conn = r.conn
      if (!r.open) {
        if (login) await navigator.clipboard.writeText(login).catch(() => {}); setAuth(r.auth!); if (w) { w.opener = null; w.location.replace(r.auth!) } setStep('attend')
        for (const end = Date.now() + 9 * 60_000; !conn;) { await new Promise(x => setTimeout(x, 1500)); if (!live.current || run.current !== me) return; if (Date.now() > end) throw new Error('Trop long. Recommence quand tu veux.'); conn = (await local<{ conn?: Conn }>('mcp/result', { state: r.state })).conn }
      } else w?.close()
      setStep('lit'); const t = await m.link(s.key, s.name, conn!); if (!live.current) return; setN(t.filter(x => x.read).length); setStep('fini'); toast(`${s.name} relié`)
    } catch (x) { if (run.current !== me) return; w?.close(); if (live.current) { setErr((x as Error).message); setStep('') } }
  }
  if (step === 'fini') return <Modal icon={brand(s.host)} title={`${s.name} est relié`} sub="Le lien reste en place" onClose={onClose}><div className="body"><div className="done0"><span><Check size={30} aria-hidden /></span><p>{n ? `Tes agents peuvent maintenant lire ${n} type${n > 1 ? 's' : ''} d’informations dans ${s.name}. Pose-leur une question.` : `${s.name} répond, mais ne propose rien à lire pour l’instant.`}</p></div><footer><button className={onNext ? 'btn ghost' : 'btn'} onClick={onClose}>Terminé</button>{onNext && <button className="btn" onClick={onNext[1]}>{onNext[0]}</button>}</footer></div></Modal>
  return <Modal guard icon={given ? brand(s.host) : Link2} title={given ? `Se connecter à ${s.name}` : 'Relier un autre service'} sub={given ? s.what : 'Tout service qui donne une adresse MCP'} onClose={onClose}><form onSubmit={go} noValidate autoComplete="off">
    {!step ? <>
      {!given && <div className="field"><span className="lab">Quel service ?</span><div className="brandgrid">{MORE_MCP.map(x => <button type="button" key={x.key} onClick={() => { setChosen(x); setErr('') }}><ServiceIcon host={x.host} icon={Globe} size={22} />{x.name}</button>)}</div></div>}
      {!given && <div className="field"><label htmlFor="du">Ou l’adresse MCP du service</label><input id="du" inputMode="url" placeholder="https://mcp.monservice.com/mcp" value={url} onChange={e => { setUrl(e.target.value); setErr('') }} /><small>Elle est dans l’aide du service, à la page « MCP » ou « Connecteurs IA ».</small></div>}
      <ol className="steps"><li>YAK ouvre la page de connexion de {s.name}.</li><li>Tu te connectes avec ton compte et tu acceptes.</li><li>Le lien est gardé, chiffré. Tu n’auras plus à le refaire.</li></ol>
      {given && <><Fields login={login} pass={pass} saved={!!acc.pass} set={x => setV(o => ({ ...o, ...x }))} /><p className="quiet gapb">Facultatif. YAK les range dans ton coffre et te les redonne à coller. Ils ne servent qu’à toi, sur la page de {s.name}.</p></>}
      {s.note && <p className="note">{s.note}</p>}</>
      : <div className="waitbox" role="status"><Loader size={26} className="spin" aria-hidden /><b>{step === 'lit' ? `Lecture de ${s.name}…` : step === 'ouvre' ? 'Ouverture de la page de connexion…' : `Connecte-toi dans la fenêtre de ${s.name}`}</b>{step === 'attend' && <><p>YAK continue tout seul dès que tu as accepté.</p><div className="btns">{login && <button type="button" className="btn ghost sm" onClick={() => copy(login, 'Identifiant')}><Copy size={15} aria-hidden />Identifiant</button>}{ready && <button type="button" className="btn ghost sm" onClick={() => copy(ready, 'Mot de passe', true)}><Copy size={15} aria-hidden />Mot de passe</button>}<a className="btn ghost sm" href={auth} target="_blank" rel="noopener noreferrer">Rouvrir la page<ExternalLink size={14} aria-hidden /></a></div></>}</div>}
    {err && <p className="err" role="alert">{err}</p>}
    <footer>{onKey && !step && <button type="button" className="link" onClick={onKey}><KeyRound size={15} aria-hidden />Utiliser une clé</button>}<button type="button" className="btn ghost" onClick={() => { if (step) { run.current++; setStep('') } else onClose() }}>Annuler</button>{!step && <button className="btn"><LogIn size={16} aria-hidden />Se connecter</button>}</footer></form></Modal>
}
/** Un service relié : ce que YAK y lit, qui peut le lire, et comment couper */
export function DirectManage({ k, onAgain, onClose }: { k: string; onAgain(): void; onClose(): void }) {
  const { toast } = useApp(), m = useMcp(), x = m.linked.find(s => s.key === k), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [cut, setCut] = useState(false); if (!x) return null
  const can = x.tools.filter(t => t.read), host = [...MCPS, ...MORE_MCP].find(s => s.key === k)?.host ?? hostOf(x.url)
  const test = async () => { setErr(''); setBusy(true); try { const t = await m.refresh(k); toast(`${x.name} répond, ${t.filter(y => y.read).length} lectures possibles`) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) } }
  return <Modal wide icon={brand(host)} title={x.name} sub={`Relié avec ton compte, vérifié ${ago(x.at)}`} onClose={onClose}><div className="body">
    <label className="switch rowsw"><span className="grow"><b>Utilisable par tes agents</b><small>Ils y lisent ce que tu demandes. YAK n’y écrit jamais.</small></span><input type="checkbox" role="switch" checked={!x.off} onChange={e => m.share(k, e.target.checked)} /></label>
    <h3 className="fgroup">Ce que YAK peut lire<span className="pill">{can.length}</span></h3>{can.length ? <ul className="mini toolist">{can.map(t => <li key={t.name}><ShieldCheck size={16} aria-hidden /><span className="grow">{t.title || t.name.replace(/[-_]+/g, ' ')}<small>{t.about}</small></span></li>)}</ul> : <p className="quiet">Ce service ne propose aucune lecture à YAK.</p>}
    {x.tools.length > can.length && <p className="quiet">{x.tools.length - can.length} action{x.tools.length - can.length > 1 ? 's' : ''} d’écriture bloquée{x.tools.length - can.length > 1 ? 's' : ''} par YAK.</p>}{err && <p className="err" role="alert">{err}</p>}
    <footer><button type="button" className="link red" onClick={() => setCut(true)}>Déconnecter</button><button type="button" className="btn ghost" onClick={onAgain}>Se reconnecter</button><button type="button" className="btn" disabled={busy} onClick={test}><RefreshCw size={16} aria-hidden />{busy ? 'Test…' : 'Tester'}</button></footer></div>
    {cut && <Confirm title={`Déconnecter ${x.name} ?`} text={`YAK oublie cet accès. Tu peux aussi le retirer dans les réglages de ${x.name}.`} action="Déconnecter" onClose={() => setCut(false)} onYes={() => { m.drop(k); onClose() }} />}</Modal>
}
/** Un compte en ligne : l'adresse, l'identifiant, le mot de passe. Ensuite, un clic suffit. */
export function AccountForm({ onClose }: { onClose(): void }) {
  const { save, vault, demo, toast } = useApp(), copy = useCopy(), l = SERVICES.filter(x => x[1] === 'login'), [svc, setSvc] = useState(''), [url, setUrl] = useState(''), [v, setV] = useState({ login: '', pass: '' }), [pid, setPid] = useState(''), [err, setErr] = useState('')
  const go = (open: boolean) => async (e: FormEvent | React.MouseEvent) => {
    e.preventDefault(); const u = safeUrl(url); if (!u) return setErr('Choisis un service ou écris l’adresse de la page de connexion'); if (!v.login.trim()) return setErr('Écris ton identifiant'); if (!v.pass) return setErr('Écris ton mot de passe'); if (demo) return setErr('Démonstration : range tes vrais accès dans ta version installée.'); if (!vault) return setErr('Le coffre s’est refermé')
    if (open) { window.open(u, '_blank', 'noopener,noreferrer'); copy(v.login.trim(), 'Identifiant') } const id = newId(), name = svc || hostOf(u); save('secrets', { id, type: 'login', label: name, projectId: pid || undefined, ...await seal(vault, id, { url: u, login: v.login.trim(), password: v.pass }), createdAt: new Date().toISOString() }); if (!open) toast(`${name} est dans ton coffre`); onClose()
  }
  return <Modal guard wide icon={LogIn} title="Ajouter un compte" sub="Un identifiant et un mot de passe, gardés chiffrés" onClose={onClose}><form onSubmit={go(true)} noValidate autoComplete="off">
    <div className="field"><span className="lab">Quel service ?</span><div className="brandgrid">{l.map(x => <button type="button" key={x[0]} aria-pressed={svc === x[0]} onClick={() => { setSvc(x[0]); setUrl(x[2]); setErr('') }}><ServiceIcon host={hostOf(x[2])} icon={Globe} size={22} />{x[0]}</button>)}</div></div>
    <div className="field"><label htmlFor="au">Page de connexion</label><input id="au" inputMode="url" placeholder="https://monservice.fr/connexion" value={url} onChange={e => { setUrl(e.target.value); if (svc && l.find(x => x[0] === svc)?.[2] !== e.target.value) setSvc(''); setErr('') }} /></div>
    <Fields login={v.login} pass={v.pass} saved={false} set={x => { setV(o => ({ ...o, ...x })); setErr('') }} />
    <div className="field"><span className="lab">Projet</span><ProjectSelect value={pid} onChange={setPid} none="Tous mes projets" /></div>
    {err && <p className="err" role="alert">{err}</p>}<footer><button type="button" className="btn ghost" onClick={onClose}>Annuler</button><button type="button" className="btn ghost" onClick={go(false)}>Garder seulement</button><button className="btn"><LogIn size={16} aria-hidden />Garder et ouvrir</button></footer></form></Modal>
}
/** Les comptes du coffre, à ouvrir en un clic : la page, l'identifiant copié, puis le mot de passe */
export function Accounts({ onAdd, onUnlock }: { onAdd(): void; onUnlock(): void }) {
  const { data, vault, project, setSecret, go } = useApp(), copy = useCopy(), l = data.secrets.filter(s => (s.type ?? 'login') === 'login').sort((a, b) => a.label.localeCompare(b.label)), clear = useClear(l), [next, setNext] = useState('')
  const act = (s: Secret): ReactNode => { const c = clear[s.id], u = safeUrl(c?.url); return !vault ? null : !c ? null : next === s.id && c.password ? <button className="btn sm" onClick={() => { copy(c.password, 'Mot de passe', true); setNext('') }}><Copy size={15} aria-hidden />Mot de passe</button> : u ? <a className="btn ghost sm" href={u} target="_blank" rel="noopener noreferrer" onClick={() => { if (c.login) copy(c.login, 'Identifiant'); setNext(s.id) }}><LogIn size={15} aria-hidden />Se connecter</a> : <button className="btn ghost sm" onClick={() => copy(c.password, 'Mot de passe', true)}><Copy size={15} aria-hidden />Mot de passe</button> }
  return <section className="card set accts"><header><h2>Mes comptes</h2><span className="btns">{l.length > 0 && !vault && <button className="btn ghost sm" onClick={onUnlock}><Lock size={15} aria-hidden />Ouvrir le coffre</button>}<button className="btn sm" onClick={onAdd}><Plus size={15} aria-hidden />Ajouter un compte</button></span></header>
    <p>Hébergeur, banque, impôts, boutique : YAK ouvre la page et te donne l’identifiant puis le mot de passe à coller.</p>
    {l.length > 0 && <ul className="mini">{l.slice(0, 8).map(s => <li key={s.id}><span className="sicon"><ServiceIcon host={hostOf(clear[s.id]?.url) || undefined} icon={KeyRound} size={18} /></span><button className="grow" onClick={() => setSecret(s.id)}>{s.label}<small>{clear[s.id]?.login || project(s.projectId)?.name || 'Tous mes projets'}</small></button>{act(s)}</li>)}</ul>}{l.length > 8 && <button className="link" onClick={() => go('coffre')}>Voir les {l.length} comptes<ArrowRight size={15} aria-hidden /></button>}</section>
}
