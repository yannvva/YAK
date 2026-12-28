import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { createClient, type Session } from '@supabase/supabase-js'
import { AppProvider } from './ctx'
import { App } from './App'
import { plainError, supaStore } from './lib/supa'
import { googleToken } from './lib/google'
import { idbCache } from './lib/cache'
import type { TwoStep } from './pages/Settings'
const LOGO = '/logo.webp' // déjà chargé par l'écran d'ouverture

const env = import.meta.env
const db = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_KEY, { auth: { flowType: 'pkce', persistSession: true, autoRefreshToken: true, detectSessionInUrl: true } })
const GOOGLE = env.VITE_SUPABASE_GOOGLE === '1'
const why = (e: { message?: string; code?: string } | null) => { const m = e?.message ?? '', c = e?.code ?? ''
  return /invalid_credentials|Invalid login/i.test(c + m) ? 'Adresse ou mot de passe incorrect' : /email_not_confirmed|not confirmed/i.test(c + m) ? 'Confirme d’abord ton adresse : ouvre le message reçu à l’inscription' : /over_.*rate|rate limit|too many/i.test(c + m) ? 'Trop d’essais. Attends quelques minutes.' : /weak_password|at least/i.test(c + m) ? 'Mot de passe trop simple : 12 caractères au minimum' : /mfa_verification|Invalid TOTP/i.test(c + m) ? 'Code incorrect ou expiré. Prends le code affiché maintenant.' : /mfa_.*disabled/i.test(c) ? 'Active d’abord « TOTP » dans Supabase, Authentication, Multi-Factor' : /signup_disabled/i.test(c) ? 'Les inscriptions sont fermées dans Supabase' : plainError(e).message }
let live: { settle(): Promise<number>; clear(): Promise<void> } | null = null
const logout = async () => { const left = await live?.settle(); if (left) throw new Error(`${left} changement${left > 1 ? 's' : ''} pas encore envoyé${left > 1 ? 's' : ''}. Attends le retour du réseau avant de te déconnecter.`); const { error } = await db.auth.signOut(); if (error) throw plainError(error); await live?.clear().catch(() => {}); for (const k of ['yvpro-lanceur', 'yvpro-tests', 'yak-vu']) localStorage.removeItem(k); location.replace(location.pathname) }

const good = (e: any) => { if (e) throw new Error(why(e)) }
const verified = async () => { const { data, error } = await db.auth.mfa.listFactors(); good(error); return data!.totp.find(f => f.status === 'verified')?.id }
const two: TwoStep = {
  on: verified,
  async start() { const l = await db.auth.mfa.listFactors(); good(l.error); for (const f of l.data!.all) if (f.status !== 'verified') await db.auth.mfa.unenroll({ factorId: f.id }); const { data, error } = await db.auth.mfa.enroll({ factorType: 'totp', friendlyName: 'YAK' }); good(error); const d = data as { id: string; totp: { qr_code: string; secret: string } }; return { id: d.id, qr: d.totp.qr_code, key: d.totp.secret } },
  async confirm(id, code) { good((await db.auth.mfa.challengeAndVerify({ factorId: id, code })).error) },
  async stop(id) { good((await db.auth.mfa.unenroll({ factorId: id })).error); await db.auth.refreshSession() },
}
/** Les fichiers envoyés sont privés : le lien est créé au clic et ne vaut qu'une minute */
const FILES = `${env.VITE_SUPABASE_URL}/storage/v1/object/public/documents/`
function openFile(e: MouseEvent) {
  const a = (e.target as Element | null)?.closest?.('a'); if (!a?.href.startsWith(FILES)) return; e.preventDefault()
  const w = window.open('', '_blank'); db.storage.from('documents').createSignedUrl(decodeURIComponent(a.href.slice(FILES.length)), 60).then(({ data }) => { if (!w) return; if (data) { w.opener = null; w.location.replace(data.signedUrl) } else w.close() })
}
document.addEventListener('click', openFile, true); document.addEventListener('auxclick', openFile, true)
export default function SupabaseRoot() {
  const [s, setS] = useState<Session | null | undefined>(undefined), [reset, setReset] = useState(false), [ok, setOk] = useState<'?' | 'oui' | 'non' | string>('?'), uid = s?.user.id, known = !!uid && localStorage.getItem('yak-vu') === uid
  useEffect(() => { const { data } = db.auth.onAuthStateChange((e, x) => { if (e === 'PASSWORD_RECOVERY') setReset(true); setS(o => o && o.access_token === x?.access_token ? o : x) }); return () => data.subscription.unsubscribe() }, [])
  const check = async () => { setOk(known ? 'oui' : '?'); const hi = db.rpc('bonjour').then(r => r); try { const f = await verified(); if (f && (await db.auth.mfa.getAuthenticatorAssuranceLevel()).data?.currentLevel !== 'aal2') return setOk('code:' + f) } catch (e) { return known ? undefined : setOk((e as Error).message) } hi.then(r => { if (known && r.error) return; if (r.data?.actif) localStorage.setItem('yak-vu', uid!); else localStorage.removeItem('yak-vu'); setOk(r.error ? r.error.code === 'PGRST202' ? 'sql' : plainError(r.error).message : r.data?.actif ? 'oui' : 'non') }) }
  useEffect(() => { if (uid) check() }, [uid])
  const go = ok === 'oui' || ok === '?' && known, store = useMemo(() => uid && go ? supaStore(db, uid, { google: googleToken, driveToken: c => googleToken([`https://www.googleapis.com/auth/drive.${c ? '' : 'metadata.'}readonly`]) }, idbCache(uid)) : null, [uid, go])
  useEffect(() => { live = uid ? { settle: async () => store ? store.settle() : 0, clear: () => idbCache(uid).clear() } : null; return () => store?.stop() }, [store, uid])
  if (s === undefined || uid && ok === '?' && !known) return <div className="gate"><p>Connexion…</p></div>
  if (uid && ok.startsWith('code:')) return <Code id={ok.slice(5)} onOk={check} />
  if (reset && uid) return <NewPass onDone={() => setReset(false)} />
  if (!s) return <Login />
  if (!store) return <div className="gate"><h1>{ok === 'non' ? 'Ton compte attend une validation' : ok === 'sql' ? 'La base n’est pas encore prête' : 'Connexion impossible'}</h1><p>{ok === 'non' ? `${s.user.email} est bien enregistré. Le superadmin doit maintenant t’ouvrir l’accès.` : ok === 'sql' ? 'Lance le fichier supabase/schema.sql dans SQL Editor, puis réessaie.' : ok}</p><div className="btns"><button className="btn" onClick={check}>Réessayer</button><button className="btn ghost" onClick={() => logout().catch(() => location.reload())}>Changer de compte</button></div></div>
  return <AppProvider key={uid} store={store} demo={false}><App email={s.user.email ?? ''} account={{ has: () => true, set: async p => { const { error } = await db.auth.updateUser({ password: p }); if (error) throw new Error(why(error)) }, two }} onLogout={logout} /></AppProvider>
}
const Frame = ({ children }: { children: React.ReactNode }) => <><div className="wall" aria-hidden><i /><i /><i /><i /></div><div className="gate"><section className="card login"><img src={LOGO} alt="" width="150" height="150" /><h1>YAK</h1>{children}</section></div></>
function Code({ id, onOk }: { id: string; onOk(): void }) {
  const [c, setC] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  return <Frame><form noValidate onSubmit={async e => { e.preventDefault(); if (!/^\d{6}$/.test(c)) return setMsg('Écris les 6 chiffres'); setBusy(true); try { await two.confirm(id, c); onOk() } catch (x) { setMsg((x as Error).message); setC('') } finally { setBusy(false) } }}><div className="field"><label htmlFor="mfa">Code de ton application</label><input id="mfa" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={c} onChange={e => setC(e.target.value.replace(/\D/g, ''))} /></div>{msg && <p className="err" role="alert">{msg}</p>}<button className="btn" disabled={busy}>{busy ? 'Un instant…' : 'Continuer'}</button></form><p className="alt"><button className="link" onClick={() => logout().catch(() => location.reload())}>Changer de compte</button></p></Frame>
}
function NewPass({ onDone }: { onDone(): void }) {
  const [p, setP] = useState(''), [msg, setMsg] = useState('')
  return <Frame><form noValidate onSubmit={async e => { e.preventDefault(); if (p.length < 12) return setMsg('12 caractères au minimum'); const { error } = await db.auth.updateUser({ password: p }); if (error) setMsg(why(error)); else onDone() }}><div className="field"><label htmlFor="np">Nouveau mot de passe</label><input id="np" type="password" autoComplete="new-password" value={p} onChange={e => setP(e.target.value)} /></div>{msg && <p className="err" role="alert">{msg}</p>}<button className="btn">Enregistrer</button></form></Frame>
}
function Login() {
  const [mode, setMode] = useState<'entrer' | 'creer'>('entrer'), [v, setV] = useState({ email: '', pass: '', name: '' }), [msg, setMsg] = useState(() => { const q = new URLSearchParams(location.hash.slice(1) || location.search); return q.get('error_description') ? 'Ce lien a expiré ou a déjà servi. Demande-en un nouveau.' : '' }), [sent, setSent] = useState(''), [busy, setBusy] = useState(false), back = location.origin + location.pathname, mail = v.email.trim().toLowerCase(), set = (x: Partial<typeof v>) => setV(o => ({ ...o, ...x }))
  async function submit(e: FormEvent) {
    e.preventDefault(); setMsg(''); if (!mail || !v.pass) return setMsg('Écris ton adresse e-mail et ton mot de passe'); if (mode === 'creer' && v.pass.length < 12) return setMsg('12 caractères au minimum pour le mot de passe'); setBusy(true)
    try { if (mode === 'entrer') { const { error } = await db.auth.signInWithPassword({ email: mail, password: v.pass }); if (error) setMsg(why(error)) } else { const { data, error } = await db.auth.signUp({ email: mail, password: v.pass, options: { emailRedirectTo: back, data: { full_name: v.name.trim() } } }); if (error) setMsg(why(error)); else if (!data.session) setSent(`Un message part à ${mail}. Ouvre son lien pour confirmer ton adresse, puis connecte-toi.`) } } finally { setBusy(false) }
  }
  const forgot = async () => { if (!mail) return setMsg('Écris d’abord ton adresse e-mail'); const { error } = await db.auth.resetPasswordForEmail(mail, { redirectTo: back }); if (error) setMsg(why(error)); else setSent(`Si un compte existe pour ${mail}, un message pour changer le mot de passe vient de partir.`) }
  if (sent) return <Frame><p className="quiet" role="status">{sent}</p><button className="btn ghost" onClick={() => { setSent(''); setMode('entrer') }}>Retour</button></Frame>
  return <Frame><form onSubmit={submit} noValidate>{mode === 'creer' && <div className="field"><label htmlFor="nom">Nom</label><input id="nom" autoComplete="name" value={v.name} onChange={e => set({ name: e.target.value })} /></div>}
    <div className="field"><label htmlFor="mail">Adresse e-mail</label><input id="mail" type="email" autoComplete="username" value={v.email} onChange={e => set({ email: e.target.value })} /></div><div className="field"><label htmlFor="pass">Mot de passe</label><input id="pass" type="password" autoComplete={mode === 'entrer' ? 'current-password' : 'new-password'} value={v.pass} onChange={e => set({ pass: e.target.value })} />{mode === 'creer' && <small>Celui de YAK. Le mot de passe du coffre est à part.</small>}</div>
    {msg && <p className="err" role="alert">{msg}</p>}<button className="btn" disabled={busy}>{busy ? 'Un instant…' : mode === 'entrer' ? 'Se connecter' : 'Créer mon compte'}</button></form>
    {GOOGLE && <button className="btn ghost" onClick={() => db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back } }).then(r => r.error && setMsg(why(r.error)))}>Continuer avec Google</button>}
    <p className="alt"><button className="link" onClick={() => { setMode(mode === 'entrer' ? 'creer' : 'entrer'); setMsg('') }}>{mode === 'entrer' ? 'Créer un compte' : 'J’ai déjà un compte'}</button>{mode === 'entrer' && <button className="link" onClick={forgot}>Mot de passe oublié</button>}</p></Frame>
}
