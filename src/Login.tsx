import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { AppProvider } from './ctx'
import { App } from './App'
import { cloudStore, finishLink, hasPassword, isLink, login, logout, passwordLogin, resetPassword, sendLink, setPassword, watchUser } from './lib/cloud'
const LOGO = '/logo.webp' // déjà chargé par l'écran d'ouverture

const OWNER = (import.meta.env.VITE_OWNER_EMAIL ?? '').toLowerCase()
const LAST = 'yvpro-email'
const why = (e: unknown) => { const c = (e as { code?: string }).code ?? ''
  return c.includes('popup-closed') || c.includes('cancelled') ? '' : c.includes('unauthorized-domain') ? 'Ajoute ce domaine dans Firebase, Authentication, Paramètres, Domaines autorisés.' : c.includes('operation-not-allowed') ? 'Active ce mode de connexion dans Firebase, Authentication, Mode de connexion.' : c.includes('invalid-action-code') || c.includes('expired') ? 'Ce lien a expiré ou a déjà servi. Demande-en un nouveau.' : `Connexion impossible : ${c || (e as Error).message}` }

export default function Cloud() {
  const [user, setUser] = useState<{ uid: string; email: string | null } | null | undefined>(undefined)
  const [email, setEmail] = useState(''), [msg, setMsg] = useState(''), [sent, setSent] = useState(''), [pass, setPass] = useState(''), [busy, setBusy] = useState(false)
  const [link, setLink] = useState(isLink)
  useEffect(() => watchUser(setUser), [])
  useEffect(() => { if (!link) return; const e = localStorage.getItem(LAST); if (e) finishLink(e).then(() => setLink(false)).catch(x => { setMsg(why(x)); setLink(false) }) }, [])
  const store = useMemo(() => user ? cloudStore(user.uid) : null, [user?.uid])
  if (user === undefined) return <div className="gate"><p>Connexion…</p></div>
  if (user && store) return OWNER && user.email?.toLowerCase() !== OWNER
    ? <div className="gate"><h1>Ce compte n’a pas accès</h1><p>{user.email} n’est pas le compte propriétaire de YAK.</p><button className="btn" onClick={logout}>Changer de compte</button></div>
    : <AppProvider key={user.uid} store={store} demo={false}><App account={{ has: hasPassword, set: setPassword }} email={user.email ?? ''} onLogout={logout} /></AppProvider>
  const mine = (m: string) => { if (OWNER && m !== OWNER) { setMsg('Cette adresse n’est pas celle du propriétaire.'); return false } return true }
  async function byMail() {
    setMsg(''); const m = email.trim().toLowerCase()
    if (!m) return setMsg('Écris d’abord ton adresse e-mail.')
    if (!mine(m)) return
    try { if (link) { await finishLink(m); setLink(false) } else { await sendLink(m); localStorage.setItem(LAST, m); setSent(`Lien envoyé à ${m}. Ouvre-le sur cet appareil pour te connecter.`) } } catch (x) { setMsg(why(x)) }
  }
  async function byPassword(e: FormEvent) {
    e.preventDefault(); if (link) return byMail()
    setMsg(''); const m = email.trim().toLowerCase()
    if (!m || !pass) return setMsg('Écris ton adresse e-mail et ton mot de passe.')
    if (!mine(m)) return
    setBusy(true)
    try { await passwordLogin(m, pass) } catch (x) { const c = (x as { code?: string }).code ?? ''; setMsg(/wrong-password|invalid-credential|user-not-found|invalid-login/.test(c) ? 'Adresse ou mot de passe incorrect. Première fois ? Connecte-toi avec Google, puis crée ton mot de passe dans Réglages.' : c.includes('too-many') ? 'Trop d’essais. Attends quelques minutes ou connecte-toi avec Google.' : why(x)) } finally { setBusy(false) }
  }
  async function forgot() { setMsg(''); const m = email.trim().toLowerCase(); if (!m) return setMsg('Écris d’abord ton adresse e-mail.'); if (!mine(m)) return; try { await resetPassword(m); setSent(`Si un mot de passe existe pour ${m}, un e-mail pour le changer vient de partir.`) } catch (x) { setMsg(why(x)) } }
  return <><div className="wall" aria-hidden><i /><i /><i /><i /></div><div className="gate"><section className="card login"><img src={LOGO} alt="" width="150" height="150" /><h1>YAK</h1>
    {sent ? <><p className="quiet" role="status">{sent}</p><button className="btn ghost" onClick={() => setSent('')}>Retour</button></> : <>
      <form onSubmit={byPassword} noValidate><div className="field"><label htmlFor="mail">Adresse e-mail</label><input id="mail" type="email" autoComplete="username" value={email} onChange={e => setEmail(e.target.value)} /></div>
        {!link && <div className="field"><label htmlFor="pass">Mot de passe</label><input id="pass" type="password" autoComplete="current-password" value={pass} onChange={e => setPass(e.target.value)} /></div>}
        {msg && <p className="err" role="alert">{msg}</p>}<button className="btn" disabled={busy}>{link ? 'Terminer la connexion' : busy ? 'Connexion…' : 'Se connecter'}</button></form>
      {!link && <><button className="btn ghost" onClick={() => login().catch(x => setMsg(why(x)))}>Continuer avec Google</button><p className="alt"><button className="link" onClick={byMail}>Recevoir un lien par e-mail</button><button className="link" onClick={forgot}>Mot de passe oublié</button></p></>}</>}</section></div></>
}
