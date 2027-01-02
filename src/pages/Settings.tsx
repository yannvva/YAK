import { Check, History } from 'lucide-react'
import { Leftover } from './Welcome'
import { useEffect, useState } from 'react'
import { useApp } from '../ctx'
import { Confirm, Modal, Segment, useMore } from '../ui'
import type { Coll, Trash } from '../types'
import { Copies } from '../copies'
import { Running } from '../marche'
import { readBackup, whyNot, SAVED, type Backup } from '../lib/backup'
import { openVault, seal, unseal } from '../lib/vault'
import { UnlockModal } from './Unlock'
import { DELAYS, readIdle, saveIdle, sleepNow } from './Idle'
import { MailSettings } from './MailSettings'
import { applyPalette, applyTheme, PALETTES, paletteVars, readPalette, readTheme, applyFond, readFond } from '../theme'
import { ago, landed, today } from '../lib/logic'
import { ROLES } from '../lib/team'
import { Select } from '../select'

/** Code à 6 chiffres d'une application (Google Authenticator, 1Password…) demandé à la connexion */
export type TwoStep = { on(): Promise<string | undefined>; start(): Promise<{ id: string; qr: string; key: string }>; confirm(id: string, code: string): Promise<void>; stop(id: string): Promise<void> }
export type Account = { has(): boolean; set(p: string): Promise<void>; two?: TwoStep }
function TwoForm({ two }: { two: TwoStep }) {
  const { toast } = useApp(), [id, setId] = useState<string | null | undefined>(undefined), [neu, setNeu] = useState<{ id: string; qr: string; key: string } | null>(null), [code, setCode] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [off, setOff] = useState(false)
  useEffect(() => { two.on().then(x => setId(x ?? null), e => setErr((e as Error).message)) }, [])
  const run = async (f: () => Promise<void>) => { setErr(''); setBusy(true); try { await f() } catch (e) { setErr((e as Error).message) } finally { setBusy(false) } }
  return <div className="conn"><div><b>Double vérification</b><small>{id ? 'Active. Un code est demandé à chaque connexion.' : 'Un code de ton téléphone en plus du mot de passe. Conseillé.'}</small></div>{id !== undefined && !neu && <button className="btn ghost" disabled={busy} onClick={() => id ? setOff(true) : run(async () => setNeu(await two.start()))}>{id ? 'Désactiver' : 'Activer'}</button>}
    {neu && <form className="pwform two" onSubmit={e => { e.preventDefault(); if (!/^\d{6}$/.test(code)) return setErr('Écris les 6 chiffres'); run(async () => { await two.confirm(neu.id, code); setId(neu.id); setNeu(null); setCode(''); toast('Double vérification active') }) }}><img src={neu.qr} alt="Code à scanner avec ton application" width="168" height="168" /><div><p>Scanne ce code avec ton application, puis écris le code affiché.</p><details><summary>Je ne peux pas scanner</summary><code>{neu.key}</code></details><div className="field"><label htmlFor="tw">Code à 6 chiffres</label><input id="tw" inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={code} onChange={e => setCode(e.target.value.replace(/\D/g, ''))} /></div><div className="btns"><button className="btn" disabled={busy}>Activer</button><button type="button" className="btn ghost" onClick={() => { setNeu(null); setErr('') }}>Annuler</button></div><small className="quiet">Téléphone perdu : le code se retire dans Supabase, Authentication, Users.</small></div></form>}
    {err && <small className="err" role="alert">{err}</small>}{off && <Confirm title="Désactiver la double vérification ?" text="Ton mot de passe suffira pour ouvrir YAK." action="Désactiver" onClose={() => setOff(false)} onYes={() => run(async () => { await two.stop(id!); setId(null); toast('Double vérification désactivée') })} />}</div>
}
function PasswordForm({ account }: { account: Account }) {
  const { toast } = useApp(), [has, setHas] = useState(account.has), [open, setOpen] = useState(false), [v, setV] = useState(['', '']), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr('')
    if (v[0].length < 12) return setErr('12 caractères au minimum')
    if (v[0] !== v[1]) return setErr('Les deux saisies sont différentes')
    setBusy(true)
    try { await account.set(v[0]); setHas(true); setOpen(false); setV(['', '']); toast('Mot de passe de connexion enregistré') } catch (x) { const c = (x as { code?: string }).code ?? ''; setErr(c.includes('recent-login') ? 'Par sécurité, déconnecte-toi, reconnecte-toi, puis recommence.' : c.includes('password') ? 'La base refuse ce mot de passe : choisis-en un plus solide.' : `Non enregistré : ${c || (x as Error).message}`) } finally { setBusy(false) }
  }
  return <div className="conn"><div><b>Mot de passe de connexion</b><small>{has ? 'Actif. Il ouvre YAK, pas le coffre.' : 'Pour te connecter sans passer par Google. Différent du mot de passe maître du coffre.'}</small></div>{!open && <button className="btn ghost" onClick={() => setOpen(true)}>{has ? 'Changer' : 'Créer'}</button>}
    {open && <form className="pwform" onSubmit={submit}><div className="cols"><div className="field"><label htmlFor="np1">Nouveau mot de passe</label><input id="np1" type="password" autoComplete="new-password" value={v[0]} onChange={e => setV([e.target.value, v[1]])} /></div><div className="field"><label htmlFor="np2">Encore une fois</label><input id="np2" type="password" autoComplete="new-password" value={v[1]} onChange={e => setV([v[0], e.target.value])} /></div></div>{err && <small className="err" role="alert">{err}</small>}<div className="btns"><button className="btn" disabled={busy}>Enregistrer</button><button type="button" className="btn ghost" onClick={() => setOpen(false)}>Annuler</button></div></form>}</div>
}
function Palettes() {
  const [p, setP] = useState(readPalette)
  return <>{[...new Set(Object.values(PALETTES).map(x => x.group))].map(g => <div className="palgroup" key={g}><h3>{g}</h3><div className="pals">{Object.entries(PALETTES).filter(([, x]) => x.group === g).map(([k, x]) => <button key={k} aria-pressed={k === p} onClick={() => { setP(k); applyPalette(k) }}><span className="palview" aria-hidden style={paletteVars(k) as never}><i /><span><u /><u /><em /></span></span><b>{x.name}{k === p && <Check size={16} aria-hidden />}</b><small>{x.sub}</small></button>)}</div></div>)}</>
}
function NameForm() { const { team, store, toast } = useApp(), [n, setN] = useState(team?.me.name ?? ''); return <form className="field" onSubmit={e => { e.preventDefault(); store.team!.rename(n.trim()).then(() => toast('Nom enregistré'), x => toast((x as Error).message, true)) }}><label htmlFor="myn">Ton nom, vu par ceux avec qui tu partages</label><div className="with"><input id="myn" maxLength={80} value={n} onChange={e => setN(e.target.value)} /><button className="btn ghost" disabled={!n.trim() || n.trim() === team?.me.name}>Enregistrer</button></div></form> }
const TABS = { general: 'Général', mail: 'Mail', sauvegarde: 'Sauvegarde' }
export function Settings({ email, onLogout, onReset, account, sub }: { sub?: string; account?: Account; email?: string; onLogout?(): void | Promise<void>; onReset?(): void }) {
  const { data, own, team, toast, setVault, demo, go, store } = useApp(), tab = sub && sub in TABS ? sub : 'general', [rows, setRows] = useState<Backup | null>(null)
  const [idle, setIdle] = useState(readIdle)
  const [theme, setTheme] = useState(readTheme), [fond, setFond] = useState(readFond)
  function backup() {
    if (demo) return toast('Le téléchargement marche dans ta version installée')
    const blob = new Blob([JSON.stringify({ app: 'yak', date: new Date().toISOString(), data: Object.fromEntries(SAVED.map(c => [c, own[c]])) }, null, 2)], { type: 'application/json' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `yak-sauvegarde-${today()}.json`; a.click(); store.save('sync', { id: 'backup', projectId: '', at: new Date().toISOString() }).catch(() => {}); setTimeout(() => URL.revokeObjectURL(a.href), 5000)
  }
  const last = data.sync.find(x => x.id === 'backup')?.at
  return <><header className="page"><h1>Réglages</h1><Segment label="Rubrique" value={tab} onChange={v => go(v === 'general' ? 'reglages' : 'reglages/' + v)} options={TABS} /></header><div className="sets">
    {tab === 'general' && <><Running /><section className="card set themes"><h2>Thèmes</h2><p>Les couleurs changent partout, tout de suite. Le texte reste lisible en clair comme en sombre.</p><Palettes /></section><section className="card set"><h2>Apparence</h2><Segment label="Apparence" value={theme} options={{ auto: 'Automatique', light: 'Claire', dark: 'Sombre' }} onChange={v => { setTheme(v); applyTheme(v) }} /><div className="conn"><div><b>Fond</b><small>Discret, ou franchement coloré.</small></div><Segment label="Fond" value={fond} options={{ neutre: 'Neutre', vif: 'Couleur vive' }} onChange={v => { setFond(v); applyFond(v) }} /></div><div className="conn"><div><b>Écran de veille</b><small>L’heure et le nombre d’urgences, sans aucun détail.</small></div><span className="btns"><Select className="slim" aria-label="Délai avant la veille" value={idle} onChange={e => { setIdle(e.target.value); saveIdle(e.target.value) }}>{Object.entries(DELAYS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select><button className="btn ghost" onClick={sleepNow}>Voir</button></span></div></section><section className="card set"><h2>Réglages communs</h2><p>Écris une information une fois et envoie-la à tous tes sites, ou règle plusieurs dossiers d’un coup.</p><div className="btns"><button className="btn ghost" onClick={() => go('diffusion')}>Ouvrir Diffusion</button></div></section>{onLogout && <section className="card set"><h2>Compte</h2><p>Connecté avec {email}{team && `, ${ROLES[team.me.role][0].toLowerCase()}`}.</p>{team && <NameForm />}{account && <PasswordForm account={account} />}{account?.two && <TwoForm two={account.two} />}<button className="btn ghost" onClick={() => Promise.resolve(onLogout!()).catch(e => toast((e as Error).message, true))}>Se déconnecter</button></section>}{onReset && <section className="card set"><h2>Démonstration</h2><p>Tout ce que tu saisis ici reste dans ce navigateur. Les exemples sont fictifs.</p><button className="btn ghost" onClick={() => { setVault(null); onReset(); toast('Exemples rechargés') }}>Recharger les exemples</button></section>}</>}
    {tab === 'mail' && <MailSettings />}
    {tab === 'sauvegarde' && <Leftover />}{tab === 'sauvegarde' && <Copies onPick={setRows} />}{tab === 'sauvegarde' && <section className="card set"><h2>Fichier à ranger ailleurs</h2><p>{last ? `Dernière sauvegarde : ${ago(last)}.` : 'Aucune sauvegarde pour l’instant.'}{(!last || Date.now() - +new Date(last) > 30 * 864e5) && <strong className="err"> Fais-en une maintenant.</strong>}</p><p>Un fichier avec tous tes projets. Les mots de passe y restent chiffrés : il faudra ton mot de passe maître pour les relire.</p><div className="btns"><button className="btn" onClick={backup}>Télécharger la sauvegarde</button><label className="btn ghost">Restaurer un fichier<input type="file" accept="application/json,.json" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; const r = readBackup(await f.text()); if (r) setRows(r); else toast(whyNot, true) }} /></label></div></section>}{tab === 'sauvegarde' && <Bin />}
    </div>{rows && <Restore b={rows} onClose={() => setRows(null)} />}
  </>
}

const KIND_OF: Partial<Record<Coll, string>> = { projects: 'Projet', tasks: 'Tâche', deadlines: 'Échéance', money: 'Argent', docs: 'Document', contacts: 'Contact', companies: 'Société', mailboxes: 'Adresse e-mail', items: 'Fiche', notes: 'Note', comments: 'Message', agents: 'Agent', memories: 'Souvenir', shared: 'Élément commun', library: 'Dépôt' }
function Bin() {
  const { data, store, toast } = useApp(), l = [...data.trash].sort((a, b) => b.at.localeCompare(a.at)), [shown, more] = useMore(l, 20), [sure, setSure] = useState(false)
  const back = (t: Trash) => { const clash = t.rows.filter(r => (data[r.c] as { id: string }[]).some(x => x.id === r.item.id)); Promise.all(t.rows.filter(r => !clash.includes(r)).map(r => store.save(r.c, r.item))).then(() => store.remove([['trash', t.id]])).then(() => toast(`${t.name} : remis en place`), e => toast((e as Error).message, true)) }
  return <section className="card set"><h2>Corbeille</h2><p>Ce que tu supprimes reste ici 30 jours. Les mots de passe et les fichiers envoyés sont effacés tout de suite.</p>{l.length ? <><ul className="mini">{shown.map(t => <li key={t.id}><span className="grow">{t.name}<small>{KIND_OF[t.rows[0]?.c] ?? 'Élément'}{t.rows.length > 1 && ` et ${t.rows.length - 1} élément${t.rows.length > 2 ? 's' : ''} lié${t.rows.length > 2 ? 's' : ''}`}, supprimé {ago(t.at)}</small></span><button className="btn ghost sm" onClick={() => back(t)}>Restaurer</button></li>)}</ul>{more}<div className="btns"><button className="btn ghost" onClick={() => setSure(true)}>Vider la corbeille</button></div></> : <p className="quiet">La corbeille est vide.</p>}{sure && <Confirm title="Vider la corbeille ?" text={`${l.length} suppression${l.length > 1 ? 's' : ''} ne pourr${l.length > 1 ? 'ont' : 'a'} plus être annulée${l.length > 1 ? 's' : ''}.`} action="Vider" onClose={() => setSure(false)} onYes={() => { store.remove(l.map(t => ['trash', t.id])).then(() => toast('Corbeille vidée'), e => toast((e as Error).message, true)) }} />}</section>
}
/** Écrit une sauvegarde contrôlée. Les accès sont rechiffrés avec la clé du coffre actuel, qui n'est jamais remplacée. */
export function Restore({ b, onClose }: { b: Backup; onClose(): void }) {
  const { data, store, vault, metaSure, toast } = useApp(), [pw, setPw] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [ask, setAsk] = useState(false), has = b.secrets.length > 0 && !!b.meta, cur = data.meta[0]
  async function run(withKeys: boolean) {
    setErr('')
    if (withKeys && cur && !vault) return setAsk(true)
    if (withKeys && !cur && !metaSure) return setErr('Connecte-toi à Internet pour restaurer les accès.')
    setBusy(true)
    try {
      let l = b.secrets
      if (withKeys) { let k: CryptoKey; try { k = await openVault(pw, b.meta!) } catch { throw new Error('Ce n’est pas le mot de passe maître de cette sauvegarde.') } if (cur) l = await Promise.all(l.map(async s => ({ ...s, ...await seal(vault!, s.id, await unseal(k, s)) }))); else await store.createVault(b.meta!) }
      await landed([...b.rows.map(([c, r]) => store.save(c, r as never)), ...(withKeys ? l.map(s => store.save('secrets', s)) : [])])
      toast('Sauvegarde restaurée'); onClose()
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  return <Modal icon={History} title="Restaurer cette sauvegarde ?" onClose={onClose}><form noValidate onSubmit={e => { e.preventDefault(); run(has) }}><p>{b.rows.length} fiches{b.secrets.length > 0 && ` et ${b.secrets.length} accès`} vont être écrites. Celles qui existent déjà seront remplacées, les autres restent.</p>{b.lost && <p className="err">Détails illisibles, laissés de côté : {b.lost.slice(0, 5).join(', ')}{b.lost.length > 5 && ` et ${b.lost.length - 5} autres`}.</p>}
    {has && <div className="field gapt"><label htmlFor="bpw">Mot de passe maître de la sauvegarde</label><input id="bpw" type="password" autoComplete="off" value={pw} onChange={e => setPw(e.target.value)} /><small>Ton coffre actuel garde son mot de passe.</small></div>}{err && <small className="err" role="alert">{err}</small>}
    <footer><button type="button" className="btn ghost" onClick={onClose}>Annuler</button>{has && <button type="button" className="btn ghost" disabled={busy} onClick={() => run(false)}>Sans les accès</button>}<button className="btn" disabled={busy || has && !pw}>{busy ? 'Écriture…' : 'Restaurer'}</button></footer></form>{ask && <UnlockModal onClose={() => setAsk(false)} />}</Modal>
}
