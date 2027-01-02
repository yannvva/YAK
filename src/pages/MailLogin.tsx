import { LANCER } from '../lib/poste'
import { useEffect, useRef, useState } from 'react'
import { Copy, ExternalLink, Globe, Loader, LogIn } from 'lucide-react'
import { useApp } from '../ctx'
import { ServiceIcon } from '../parts'
import { useCopy } from '../bits'
import { local, localToken } from '../lib/local'
import { unseal } from '../lib/vault'
import { GOOGLE_MAIL, GOOGLE_SECRET } from '../lib/google'
import { isMsId, msId, setMsId } from '../lib/microsoft'
import type { Conn } from '../lib/mcp'

/** Ouvre une boîte avec son compte Google ou Microsoft : ni mot de passe, ni code à copier */
export function MailLogin({ kind, mail, onConn, onBusy, onGoogle }: { kind: 'google' | 'microsoft'; mail: string; onConn(c: Conn): Promise<void>; onBusy(b: boolean): void; /** Google n'est pas encore relié */ onGoogle?(): void }) {
  const { own, vault, demo } = useApp(), copy = useCopy(), g = own.secrets.find(s => s.id === GOOGLE_SECRET), [id, setId] = useState(msId), [ed, setEd] = useState(!msId()), [step, setStep] = useState<'' | 'attend' | 'test'>(''), [code, setCode] = useState<{ code: string; auth: string } | null>(null), [err, setErr] = useState(''), live = useRef(true), run = useRef(0), name = kind === 'google' ? 'Google' : 'Microsoft'
  useEffect(() => { live.current = true; return () => { live.current = false } }, []); useEffect(() => onBusy(!!step), [step])
  async function go() {
    setErr(''); if (demo) return setErr('Relie tes vraies boîtes dans ta version installée'); if (!localToken()) return setErr('Ouvre YAK avec « ' + LANCER + ' » pour cette connexion.'); if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail)) return setErr('Écris d’abord ton adresse e-mail en entier'); if (!vault) return setErr('Le coffre s’est refermé'); if (kind === 'microsoft' && !isMsId(id)) return setErr('Colle l’identifiant de l’application, par exemple 1b2c3d4e-…')
    const me = ++run.current, on = () => live.current && run.current === me, w = kind === 'google' ? window.open('', 'yak-connexion', 'width=560,height=760') : null; setStep('attend'); setCode(null)
    try {
      const c = g && kind === 'google' ? JSON.parse((await unseal(vault, g)).password) as Conn : null, r = await local<{ state: string; auth: string; code?: string }>('compte/start', kind === 'google' ? { kind, id: c?.client, secret: c?.secret, scopes: GOOGLE_MAIL, mail } : { kind, id: id.trim() }); if (!on()) return void w?.close()
      if (kind === 'microsoft') { setMsId(id); setEd(false); setCode({ code: r.code!, auth: r.auth }) } else if (w) { w.opener = null; w.location.replace(r.auth) }
      let conn: Conn | undefined; for (const end = Date.now() + (kind === 'google' ? 9 : 14) * 60_000; !conn;) { await new Promise(x => setTimeout(x, 1500)); if (!on()) return; if (Date.now() > end) throw new Error('Trop long. Recommence quand tu veux.'); conn = (await local<{ conn?: Conn }>('mcp/result', { state: r.state })).conn }
      setStep('test'); await onConn(conn)
    } catch (e) { if (!on()) return; w?.close(); setErr((e as Error).message); setStep('') }
  }
  const stop = () => { run.current++; setStep('') }
  if (kind === 'google' && !g) return <div className="kdoor"><p>Ta connexion Google peut aussi ouvrir cette boîte, sans mot de passe d’application.</p><div className="btns"><button type="button" className="btn ghost" onClick={onGoogle}><LogIn size={16} aria-hidden />Relier Google d’abord</button></div></div>
  return <div className="kdoor">{step ? <div className="waitbox" role="status"><Loader size={24} className="spin" aria-hidden /><b>{step === 'test' ? 'Ouverture de la boîte…' : kind === 'google' ? 'Accepte dans la fenêtre de Google' : code ? 'Écris ce code chez Microsoft' : 'Demande d’un code…'}</b>
      {step === 'attend' && kind === 'google' && <p>Choisis {mail} et coche l’accès à Gmail. « Application non validée » : c’est ton propre YAK, « Paramètres avancés », puis « Accéder ».</p>}
      {step === 'attend' && code && <><output className="mscode">{code.code}</output><div className="btns"><button type="button" className="btn" onClick={() => { copy(code.code, 'Code'); window.open(code.auth, '_blank', 'noopener,noreferrer') }}>Copier et ouvrir Microsoft<ExternalLink size={15} aria-hidden /></button><button type="button" className="btn ghost" onClick={() => copy(code.code, 'Code')}><Copy size={15} aria-hidden />Copier</button></div><p>Connecte-toi avec {mail}. YAK continue tout seul.</p></>}
      {step === 'attend' && <button type="button" className="link" onClick={stop}>Arrêter</button>}</div>
    : <>{kind === 'microsoft' && ed && <><p>Microsoft veut savoir quelle application se connecte. Tu déclares ton YAK une fois, environ cinq minutes, puis toutes tes boîtes Microsoft s’ouvrent avec un code.</p><ol className="gsteps2">
        <li><span><b>Crée l’application YAK</b><small>Nom : YAK. Types de comptes : « tout annuaire et comptes Microsoft personnels ». Puis « Inscrire ».</small></span><a className="btn ghost sm" href="https://entra.microsoft.com/#view/Microsoft_AAD_RegisteredApps/CreateApplicationBlade" target="_blank" rel="noopener noreferrer">Ouvrir<ExternalLink size={14} aria-hidden /></a></li>
        <li><span><b>Autorise la connexion par code</b><small>Dans « Authentification », mets « Autoriser les flux de clients publics » sur Oui, puis enregistre.</small></span></li>
        <li><span><b>Copie l’identifiant</b><small>« ID d’application (client) », dans « Vue d’ensemble ». Ce n’est pas une clé secrète.</small></span></li></ol>
        <div className="field"><label htmlFor="msid">ID d’application (client)</label><input id="msid" autoComplete="off" spellCheck={false} placeholder="00000000-0000-0000-0000-000000000000" value={id} onChange={e => { setId(e.target.value.trim()); setErr('') }} /><small>Si Microsoft demande un annuaire, crée d’abord un compte Azure gratuit.</small></div></>}
      <div className="btns"><button type="button" className="btn" onClick={go}><ServiceIcon host={kind === 'google' ? 'google.com' : 'microsoft.com'} icon={Globe} size={18} />Se connecter avec {name}</button>{kind === 'microsoft' && !ed && <button type="button" className="link" onClick={() => setEd(true)}>Changer d’application</button>}</div><p className="quiet">Sans mot de passe. {name} donne à YAK un accès que tu peux retirer quand tu veux.</p></>}
    {err && <p className="err" role="alert">{err}</p>}</div>
}
