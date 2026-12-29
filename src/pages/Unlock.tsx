import { useEffect, useId, useState, type FormEvent } from 'react'
import { Lock } from 'lucide-react'
import { lockAfter, LOCKS, useApp } from '../ctx'
import { Modal } from '../ui'
import { createVault, openVault } from '../lib/vault'
import { strength } from '../lib/access'

export const MIN = 12
/** Force du mot de passe, écrite en toutes lettres */
export const Force = ({ v }: { v: string }) => { const x = strength(v); return v ? <small className={'force f' + x.n} role="status"><span aria-hidden>{[1, 2, 3, 4].map(i => <i key={i} className={i <= x.n ? 'on' : ''} />)}</span>{x.label}</small> : null }
export function useVaultGate() { const { data, vault } = useApp(); return { meta: data.meta.find(m => m.id === 'vault'), vault } }

export function Unlock({ bare }: { bare?: boolean }) {
  const { store, setVault, demo, metaSure } = useApp(), { meta } = useVaultGate(), id = useId()
  const [a, setA] = useState(''), [b, setB] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr('')
    if (!meta && a.length < MIN) return setErr(`${MIN} caractères au minimum. Une phrase de quatre ou cinq mots marche bien.`)
    if (!meta && a !== b) return setErr('Les deux saisies sont différentes')
    setBusy(true)
    try {
      if (meta) setVault(await openVault(a, meta))
      else { const v = await createVault(a); await store.createVault(v.meta); setVault(v.key) }
    } catch (x) { if (!meta && (x as Error).message.includes('coffre')) return setErr((x as Error).message); if (!meta && /offline|unavailable/i.test(String((x as { code?: string }).code ?? x))) return setErr('Il faut une connexion Internet pour créer le coffre.'); setErr(meta ? 'Mot de passe maître incorrect' : 'Ce navigateur ne permet pas le chiffrement ici. Ouvre le site en https.') } finally { setBusy(false) }
  }
  if (!meta && !metaSure) return <div className={bare ? 'unlock bare' : 'unlock'}><p>Connexion à Internet nécessaire : YAK doit vérifier si ton coffre existe déjà avant de l’afficher sur cet appareil.</p></div>
  return <form className={bare ? 'unlock bare' : 'unlock'} onSubmit={submit} noValidate>
    {!bare && <><Lock size={28} aria-hidden /><h2>{meta ? 'Ouvrir le coffre' : 'Créer ton coffre'}</h2></>}
    <p>{meta ? `Il se referme après ${LOCKS[lockAfter()].toLowerCase()} sans activité.` : 'Ce mot de passe maître chiffre tous tes accès : mots de passe, clés API, clés SSH, bases. Il n’est enregistré nulle part : si tu l’oublies, le contenu du coffre est perdu.'}</p>
    {demo && <p className="warn">Démonstration : n’entre aucun vrai mot de passe ni aucune vraie clé ici.</p>}
    <div className="field"><label htmlFor={id}>Mot de passe maître</label><input id={id} type="password" autoFocus autoComplete={meta ? 'current-password' : 'new-password'} value={a} onChange={e => setA(e.target.value)} />{!meta && <Force v={a} />}</div>
    {!meta && <div className="field"><label htmlFor={id + 'b'}>Encore une fois</label><input id={id + 'b'} type="password" autoComplete="new-password" value={b} onChange={e => setB(e.target.value)} /></div>}
    {err && <small className="err" role="alert">{err}</small>}
    <button className="btn" disabled={busy || !a}>{busy ? 'Vérification…' : meta ? 'Ouvrir' : 'Créer le coffre'}</button>
  </form>
}
/** Ferme la fenêtre dès que le coffre s'ouvre */
export function UnlockModal({ onClose }: { onClose(): void }) {
  const { meta, vault } = useVaultGate()
  useEffect(() => { if (vault) onClose() }, [vault]); if (vault) return null
  return <Modal icon={Lock} title={meta ? 'Ouvrir le coffre' : 'Créer ton coffre'} onClose={onClose}><Unlock bare /></Modal>
}
