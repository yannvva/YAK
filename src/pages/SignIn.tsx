import { useId, useState, type FormEvent, type ReactNode } from 'react'
import { ArrowLeft, Eye, EyeOff, LockKeyhole, MailCheck } from 'lucide-react'
import { Segment } from '../ui'
import LOGO from '../logo.webp'

export type Auth = { enter(mail: string, pass: string): Promise<void>; /** vrai si l'adresse doit être confirmée par message */ create(mail: string, pass: string, name: string): Promise<boolean>; forgot(mail: string): Promise<void>; google?(): Promise<void> }
/** Cadre commun aux pages de connexion : logo à gauche, porte à droite */
export const Door = ({ title, hello, children }: { title: string; hello?: string; children: ReactNode }) => <><main className="signin"><section className="pitch" aria-hidden><img src={LOGO} alt="" /><h2>Tous tes projets, au même endroit</h2><p>Tâches, argent, mails, fichiers et sites. Chaque compte a son propre espace.</p></section><section className="side1"><div className="door"><img src={LOGO} alt="YAK" /><h1>{title}</h1>{hello && <p className="hello">{hello}</p>}{children}</div></section></main></>
/** Mot de passe avec bouton pour le voir et alerte majuscules */
export function PassField({ label, value, onChange, fresh, aside, hint }: { label: string; value: string; onChange(v: string): void; fresh?: boolean; aside?: ReactNode; hint?: string }) {
  const [see, setSee] = useState(false), [caps, setCaps] = useState(false), id = useId(), force = Math.min(4, (value.length >= 8 ? 1 : 0) + (value.length >= 12 ? 1 : 0) + (value.length >= 16 ? 1 : 0) + (/[^a-z]/i.test(value) && /[a-z]/i.test(value) && value.length >= 12 ? 1 : 0))
  return <div className="field"><span className="labrow"><label htmlFor={id}>{label}</label>{aside}</span><div className="passbox"><input id={id} type={see ? 'text' : 'password'} autoComplete={fresh ? 'new-password' : 'current-password'} value={value} onChange={e => onChange(e.target.value)} onKeyUp={e => setCaps(e.getModifierState('CapsLock'))} /><button type="button" aria-label={see ? 'Cacher le mot de passe' : 'Voir le mot de passe'} aria-pressed={see} onClick={() => setSee(!see)}>{see ? <EyeOff size={19} /> : <Eye size={19} />}</button></div>{caps && <p className="caps">Les majuscules sont activées.</p>}{fresh && <><span className="force" role="img" aria-label={['Trop court', 'Trop court', 'Correct', 'Bon', 'Très bon'][force]}>{[1, 2, 3, 4].map(n => <i key={n} className={force >= n ? 'on' : ''} />)}</span><small>{hint ?? '12 caractères au minimum. Une phrase facile à retenir convient très bien.'}</small></>}</div>
}
export function SignIn({ auth, start = '', onBack }: { auth: Auth; start?: string; onBack?(): void }) {
  const [mode, setMode] = useState('entrer'), [mail, setMail] = useState(() => { try { return localStorage.getItem('yak-mail') ?? '' } catch { return '' } }), [pass, setPass] = useState(''), [name, setName] = useState(''), [msg, setMsg] = useState(start), [sent, setSent] = useState(''), [busy, setBusy] = useState(false), m = mail.trim().toLowerCase(), okMail = /^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(m)
  const run = async (f: () => Promise<void>) => { setBusy(true); setMsg(''); try { await f() } catch (e) { setMsg((e as Error).message) } finally { setBusy(false) } }
  function submit(e: FormEvent) {
    e.preventDefault(); if (!okMail) return setMsg(m ? 'Cette adresse e-mail semble incomplète' : 'Écris ton adresse e-mail'); if (!pass) return setMsg('Écris ton mot de passe'); if (mode === 'creer' && pass.length < 12) return setMsg('12 caractères au minimum pour le mot de passe')
    run(async () => { if (mode === 'entrer') { await auth.enter(m, pass); try { localStorage.setItem('yak-mail', m) } catch { /* adresse à réécrire la prochaine fois */ } } else if (await auth.create(m, pass, name.trim())) setSent(`Un message part à ${m}. Ouvre son lien pour confirmer ton adresse, puis connecte-toi.`) })
  }
  if (sent) return <Door title="Regarde tes mails"><p className="hello" role="status">{sent}</p><button className="btn ghost" onClick={() => { setSent(''); setMode('entrer') }}><MailCheck size={18} />J’ai compris</button></Door>
  return <Door title={mode === 'entrer' ? 'Content de te revoir' : 'Crée ton compte'} hello={mode === 'entrer' ? 'Connecte-toi pour ouvrir ton espace.' : 'Le superadmin ouvre ensuite ton accès, sauf s’il t’a déjà invité.'}>
    <div className="tabs2"><Segment label="Connexion ou création" value={mode} onChange={v => { setMode(v); setMsg('') }} options={{ entrer: 'Se connecter', creer: 'Créer un compte' }} /></div>
    <form onSubmit={submit} noValidate>{mode === 'creer' && <div className="field"><label htmlFor="nom">Nom</label><input id="nom" autoComplete="name" value={name} onChange={e => setName(e.target.value)} /></div>}
      <div className="field"><label htmlFor="mail">Adresse e-mail</label><input id="mail" type="email" inputMode="email" autoComplete="username" autoFocus={!mail} value={mail} onChange={e => setMail(e.target.value)} /></div>
      <PassField key={mode} label="Mot de passe" value={pass} onChange={setPass} fresh={mode === 'creer'} aside={mode === 'entrer' && <button type="button" className="link" onClick={() => okMail ? run(async () => { await auth.forgot(m); setSent(`Si un compte existe pour ${m}, un message pour changer le mot de passe vient de partir.`) }) : setMsg('Écris d’abord ton adresse e-mail')}>Oublié ?</button>} />
      {msg && <p className="err" role="alert">{msg}</p>}<button className="btn" disabled={busy}>{busy ? 'Un instant…' : mode === 'entrer' ? 'Se connecter' : 'Créer mon compte'}</button></form>
    {auth.google && <><p className="or">ou</p><button className="btn ghost" disabled={busy} onClick={() => run(auth.google!)}>Continuer avec Google</button></>}
    <p className="safe"><LockKeyhole size={16} aria-hidden />Tes projets et tes fichiers ne sont visibles que par toi, sauf ce que tu partages.</p>{onBack && <button className="btn ghost" style={{ marginTop: 14 }} onClick={onBack}><ArrowLeft size={17} />Retour à la démo</button>}</Door>
}
/** Aperçu dans la démo : rien n'est envoyé ni enregistré */
export const SignInDemo = ({ onBack }: { onBack(): void }) => { const no = async () => { throw new Error('Ceci est un aperçu. La vraie connexion marche dès que ta base Supabase est reliée.') }; return <SignIn auth={{ enter: no, create: no as never, forgot: no }} onBack={onBack} /> }
