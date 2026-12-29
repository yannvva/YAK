import { useEffect, useState } from 'react'
import { createClient, type Session } from '@supabase/supabase-js'
import { AppProvider } from './ctx'
import { App } from './App'
import { plainError, supaStore } from './lib/supa'
import { googleToken } from './lib/google'
import { idbCache } from './lib/cache'
import type { TwoStep } from './pages/Settings'
import { Door, PassField, SignIn, type Auth } from './pages/SignIn'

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
  const go = ok === 'oui' || ok === '?' && known, [store, setStore] = useState<ReturnType<typeof supaStore> | null>(null)
  // Ouvert et refermé par le même effet : une seule liaison à la base, même quand React monte la page deux fois
  useEffect(() => { if (!uid || !go) return setStore(null); const x = supaStore(db, uid, { google: googleToken, driveToken: c => googleToken([`https://www.googleapis.com/auth/drive.${c ? '' : 'metadata.'}readonly`]) }, idbCache(uid)); setStore(x); return () => { x.stop(); setStore(null) } }, [uid, go])
  useEffect(() => { live = uid ? { settle: async () => store ? store.settle() : 0, clear: () => idbCache(uid).clear() } : null }, [store, uid])
  if (s === undefined || uid && ok === '?' && !known) return <div className="gate"><p>Connexion…</p></div>
  if (uid && ok.startsWith('code:')) return <Code id={ok.slice(5)} onOk={check} />
  if (reset && uid) return <NewPass onDone={() => setReset(false)} />
  if (!s) return <Login />
  if (go && !store) return <div className="gate"><p>Connexion…</p></div>
  if (!store) return <div className="gate"><h1>{ok === 'non' ? 'Ton compte attend une validation' : ok === 'sql' ? 'La base n’est pas encore prête' : 'Connexion impossible'}</h1><p>{ok === 'non' ? `${s.user.email} est bien enregistré. Le superadmin doit maintenant t’ouvrir l’accès.` : ok === 'sql' ? 'Lance le fichier supabase/schema.sql dans SQL Editor, puis réessaie.' : ok}</p><div className="btns"><button className="btn" onClick={check}>Réessayer</button><button className="btn ghost" onClick={() => logout().catch(() => location.reload())}>Changer de compte</button></div></div>
  return <AppProvider key={uid} store={store} demo={false}><App email={s.user.email ?? ''} account={{ has: () => true, set: async p => { const { error } = await db.auth.updateUser({ password: p }); if (error) throw new Error(why(error)) }, two }} onLogout={logout} /></AppProvider>
}
function Code({ id, onOk }: { id: string; onOk(): void }) {
  const [c, setC] = useState(''), [msg, setMsg] = useState(''), [busy, setBusy] = useState(false)
  const send = async (v: string) => { if (!/^\d{6}$/.test(v)) return setMsg('Écris les 6 chiffres'); setBusy(true); setMsg(''); try { await two.confirm(id, v); onOk() } catch (x) { setMsg((x as Error).message); setC('') } finally { setBusy(false) } }
  return <Door title="Vérification" hello="Ouvre ton application de codes et recopie les 6 chiffres."><form noValidate onSubmit={e => { e.preventDefault(); send(c) }}><div className="field"><label htmlFor="mfa">Code à 6 chiffres</label><input id="mfa" className="codebox" autoFocus inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={c} onChange={e => { const v = e.target.value.replace(/\D/g, ''); setC(v); if (v.length === 6 && !busy) send(v) }} /></div>{msg && <p className="err" role="alert">{msg}</p>}<button className="btn" disabled={busy}>{busy ? 'Un instant…' : 'Continuer'}</button></form><button className="btn ghost" style={{ marginTop: 10 }} onClick={() => logout().catch(() => location.reload())}>Changer de compte</button></Door>
}
function NewPass({ onDone }: { onDone(): void }) {
  const [p, setP] = useState(''), [msg, setMsg] = useState('')
  return <Door title="Nouveau mot de passe" hello="Choisis celui qui ouvrira YAK."><form noValidate onSubmit={async e => { e.preventDefault(); if (p.length < 12) return setMsg('12 caractères au minimum'); const { error } = await db.auth.updateUser({ password: p }); if (error) setMsg(why(error)); else onDone() }}><PassField label="Mot de passe" value={p} onChange={setP} fresh />{msg && <p className="err" role="alert">{msg}</p>}<button className="btn">Enregistrer</button></form></Door>
}
const back = () => location.origin + location.pathname
const auth: Auth = {
  async enter(email, password) { good((await db.auth.signInWithPassword({ email, password })).error) },
  async create(email, password, name) { const { data, error } = await db.auth.signUp({ email, password, options: { emailRedirectTo: back(), data: { full_name: name } } }); good(error); return !data.session },
  async forgot(mail) { good((await db.auth.resetPasswordForEmail(mail, { redirectTo: back() })).error) },
  ...(GOOGLE && { async google() { good((await db.auth.signInWithOAuth({ provider: 'google', options: { redirectTo: back() } })).error) } }),
}
function Login() { const q = new URLSearchParams(location.hash.slice(1) || location.search); return <SignIn auth={auth} start={q.get('error_description') ? 'Ce lien a expiré ou a déjà servi. Demande-en un nouveau.' : ''} /> }
