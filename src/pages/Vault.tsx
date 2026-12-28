import { useEffect, useId, useState, type FormEvent } from 'react'
import { AtSign, ChevronDown, Copy, Database, Eye, EyeOff, FileCode, KeyRound, Lock, LogIn, Mail, Pencil, Plus, RefreshCw, Terminal, Trash2, UserRound, Zap, type LucideIcon } from 'lucide-react'
import { newId, useApp } from '../ctx'
import { Confirm, day, Empty, IconBtn, Modal, ProjectSelect, Segment, Tag } from '../ui'
import { changeMaster, createVault, dbUrl, generate, openVault, seal, sshCommand, sshPair, unseal, type Clear } from '../lib/vault'
import { ServiceIcon } from '../parts'
import { addDays, hostOf, safeUrl, today } from '../lib/logic'
import { local, localToken } from '../lib/local'
import { ENVS, NETS, profileUrl, type MailAnswer, type MailCall, type Coll, type Secret, type SecretType } from '../types'

const MIN = 12
type F = { key: string; label: string; secret?: boolean; area?: boolean; gen?: boolean; need?: boolean; half?: boolean; select?: Record<string, string>; hint?: string }
const NOTE: F = { key: 'note', label: 'Note', area: true }, URLF: F = { key: 'url', label: 'Page de connexion ou console' }
export const TYPES: Record<SecretType, { label: string; many: string; icon: LucideIcon; ex: string; fields: F[] }> = {
  login: { label: 'Mot de passe', many: 'Mots de passe', icon: UserRound, ex: 'Hébergeur, banque, Instagram', fields: [{ key: 'login', label: 'Identifiant' }, { key: 'password', label: 'Mot de passe', secret: true, gen: true, need: true }, URLF, NOTE] },
  api: { label: 'Clé API', many: 'Clés API', icon: KeyRound, ex: 'Stripe, OpenAI, Brevo', fields: [{ key: 'login', label: 'Clé publique ou identifiant', hint: 'Si le service en donne une' }, { key: 'password', label: 'Clé secrète', secret: true, need: true }, { key: 'var', label: 'Nom de la variable', hint: 'Par exemple STRIPE_SECRET_KEY, pour copier la ligne .env' }, URLF, NOTE] },
  ssh: { label: 'Clé SSH', many: 'Clés SSH', icon: Terminal, ex: 'Serveur OVH, GitHub', fields: [{ key: 'login', label: 'Utilisateur', half: true }, { key: 'host', label: 'Serveur', half: true }, { key: 'port', label: 'Port', half: true, hint: '22 par défaut' }, { key: 'passphrase', label: 'Phrase secrète de la clé', secret: true, half: true }, { key: 'publicKey', label: 'Clé publique', area: true }, { key: 'password', label: 'Clé privée', secret: true, area: true, need: true }, NOTE] },
  bdd: { label: 'Base de données', many: 'Bases', icon: Database, ex: 'PostgreSQL de production', fields: [{ key: 'engine', label: 'Moteur', half: true, select: { postgresql: 'PostgreSQL', mysql: 'MySQL', mongodb: 'MongoDB', redis: 'Redis' } }, { key: 'dbname', label: 'Nom de la base', half: true }, { key: 'host', label: 'Serveur', half: true, need: true }, { key: 'port', label: 'Port', half: true }, { key: 'login', label: 'Utilisateur', half: true }, { key: 'password', label: 'Mot de passe', secret: true, gen: true, half: true }, URLF, NOTE] },
  supabase: { label: 'Supabase', many: 'Supabase', icon: Zap, ex: 'Supabase de production', fields: [{ key: 'login', label: 'E-mail du compte', half: true }, { key: 'host', label: 'Adresse du projet', half: true, need: true, hint: 'https://xxxx.supabase.co' }, { key: 'publicKey', label: 'Clé publique', hint: 'sb_publishable_… ou anon' }, { key: 'password', label: 'Clé secrète', secret: true, hint: 'sb_secret_… ou service_role : donne tous les droits sur tes données' }, { key: 'dbpass', label: 'Mot de passe de la base', secret: true }, URLF, NOTE] },
  social: { label: 'Réseau social', many: 'Réseaux', icon: AtSign, ex: 'Instagram de la boutique', fields: [{ key: 'login', label: 'Identifiant de connexion', half: true }, { key: 'password', label: 'Mot de passe', secret: true, gen: true, need: true, half: true }, { key: 'mail', label: 'E-mail associé', half: true }, { key: 'phone', label: 'Téléphone associé', half: true }, { key: 'codes', label: 'Codes de secours', secret: true, area: true }, NOTE] },
  mail: { label: 'Boîte mail', many: 'Boîtes mail', icon: Mail, ex: 'Contact de la boutique', fields: [{ key: 'host', label: 'Serveur IMAP', half: true, need: true, hint: 'Par exemple imap.gmail.com ou ssl0.ovh.net' }, { key: 'port', label: 'Port', half: true, hint: '993' }, { key: 'smtp', label: 'Serveur d’envoi SMTP', half: true, hint: 'Vide : lecture seule' }, { key: 'smtpPort', label: 'Port d’envoi', half: true, hint: '465 ou 587' }, { key: 'login', label: 'Identifiant', hint: 'Vide si c’est l’adresse e-mail' }, { key: 'password', label: 'Mot de passe', secret: true, need: true, hint: 'Gmail, Yahoo et iCloud : crée un mot de passe d’application' }, NOTE] },
  env: { label: 'Fichier .env', many: 'Fichiers .env', icon: FileCode, ex: 'Variables de production', fields: [{ key: 'password', label: 'Contenu du fichier', secret: true, area: true, need: true }, NOTE] },
}
const typeOf = (s: Secret): SecretType => s.type ?? 'login'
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
    <p>{meta ? 'Il se referme après 5 minutes sans activité.' : 'Ce mot de passe maître chiffre tous tes accès : mots de passe, clés API, clés SSH, bases. Il n’est enregistré nulle part : si tu l’oublies, le contenu du coffre est perdu.'}</p>
    {demo && <p className="warn">Démonstration : n’entre aucun vrai mot de passe ni aucune vraie clé ici.</p>}
    <div className="field"><label htmlFor={id}>Mot de passe maître</label><input id={id} type="password" autoFocus autoComplete={meta ? 'current-password' : 'new-password'} value={a} onChange={e => setA(e.target.value)} /></div>
    {!meta && <div className="field"><label htmlFor={id + 'b'}>Encore une fois</label><input id={id + 'b'} type="password" autoComplete="new-password" value={b} onChange={e => setB(e.target.value)} /></div>}
    {err && <small className="err" role="alert">{err}</small>}
    <button className="btn" disabled={busy || !a}>{busy ? 'Vérification…' : meta ? 'Ouvrir' : 'Créer le coffre'}</button>
  </form>
}
/** Ferme la fenêtre dès que le coffre s'ouvre */
export function UnlockModal({ onClose }: { onClose(): void }) {
  const { meta, vault } = useVaultGate()
  useEffect(() => { if (vault) onClose() }, [vault])
  return <Modal title={meta ? 'Ouvrir le coffre' : 'Créer ton coffre'} onClose={onClose}><Unlock bare /></Modal>
}
let wiping = 0
export function useCopy() {
  const { toast } = useApp()
  return async (text: string, what: string, wipe?: boolean) => {
    // Au bout de 30 secondes, on n'efface que notre secret : si tu as copié autre chose entre-temps, on n'y touche pas
    const clean = async () => { try { if (await navigator.clipboard.readText() === text) { await navigator.clipboard.writeText(''); toast('Presse-papiers vidé') } } catch { toast('Pense à vider le presse-papiers : ton secret y est peut-être encore') } }
    try { await navigator.clipboard.writeText(text); toast(`${what} : copié`); clearTimeout(wiping); if (wipe) wiping = window.setTimeout(() => { if (document.hasFocus()) clean(); else addEventListener('focus', clean, { once: true }) }, 30_000) } catch { toast('Copie bloquée par le navigateur', true) }
  }
}

/** Réglages connus : lecture, envoi, port d'envoi */
const HOSTS: [string, RegExp, string, string, string][] = [['Gmail', /^(gmail|googlemail)\./, 'imap.gmail.com', 'smtp.gmail.com', '465'], ['OVH', /(?!)/, 'ssl0.ovh.net', 'ssl0.ovh.net', '465'], ['Hostinger', /(?!)/, 'imap.hostinger.com', 'smtp.hostinger.com', '465'], ['IONOS', /(?!)/, 'imap.ionos.fr', 'smtp.ionos.fr', '465'], ['Gandi', /(?!)/, 'mail.gandi.net', 'mail.gandi.net', '465'], ['Infomaniak', /(?!)/, 'mail.infomaniak.com', 'mail.infomaniak.com', '465'], ['Zoho', /^zoho\./, 'imap.zoho.eu', 'smtp.zoho.eu', '465'], ['iCloud', /^(icloud|me|mac)\./, 'imap.mail.me.com', 'smtp.mail.me.com', '587'], ['Yahoo', /^yahoo\./, 'imap.mail.yahoo.com', 'smtp.mail.yahoo.com', '465'], ['Orange', /^(orange|wanadoo)\./, 'imap.orange.fr', 'smtp.orange.fr', '465'], ['Free', /^free\.fr/, 'imap.free.fr', 'smtp.free.fr', '465']]
export function SecretForm({ item, clear, projectId, type, onClose }: { item?: Secret; clear?: Clear; projectId?: string; type?: SecretType; onClose(): void }) {
  const { vault, save, toast, demo, store } = useApp(), id = useId()
  const [t, setT] = useState<SecretType>(item ? typeOf(item) : type ?? 'login'), [label, setLabel] = useState(item?.label ?? ''), [pid, setPid] = useState(item?.projectId ?? projectId ?? '')
  const [handle, setHandle] = useState(item?.handle ?? ''), [net, setNet] = useState(item?.net ?? 'instagram'), pub = t === 'social' || t === 'mail'
  const [env, setEnv] = useState(item?.env ?? ''), [expires, setExpires] = useState(item?.expires ?? ''), [c, setC] = useState<Clear>(clear ?? {}), [show, setShow] = useState<Record<string, boolean>>({}), [err, setErr] = useState(''), [ask, setAsk] = useState(false)
  const set = (x: Clear) => setC(o => ({ ...o, ...x })), fields = TYPES[t].fields
  async function submit(e: FormEvent) {
    e.preventDefault()
    const h = handle.trim(), name = label.trim() || (t === 'mail' ? h : t === 'social' && h ? `${NETS[net][0]} ${h}` : '')
    if (t === 'mail' && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(h)) return setErr('Écris l’adresse de la boîte')
    if (t === 'mail' && c.smtp && !['465', '587'].includes(c.smtpPort || '465')) return setErr('Le port d’envoi doit être 465 ou 587')
    if (t === 'mail' && c.port && c.port !== '993') return setErr('Seul le port sécurisé 993 est accepté')
    const miss = !name ? 'le nom' : fields.find(f => f.need && !c[f.key]?.trim())?.label.toLowerCase()
    if (miss) return setErr(`Il manque : ${miss}`)
    if (!vault) return setAsk(true)
    const sid = item?.id ?? newId(), keep: Clear = {}
    for (const f of fields) { const v = f.key === 'engine' ? c.engine || 'postgresql' : c[f.key]; if (v) keep[f.key] = v }
    try { save('secrets', { id: sid, type: t, label: name, handle: pub ? h || undefined : undefined, net: t === 'social' ? net : undefined, env: env || undefined, expires: expires || undefined, projectId: pid || undefined, ...await seal(vault, sid, keep), createdAt: item?.createdAt ?? new Date().toISOString() }, item ? 'Accès modifié' : 'Accès ajouté'); onClose() }
    catch { toast('Chiffrement impossible, rien n’a été enregistré', true) }
  }
  const [okm, setOkm] = useState(''), [testing, setTesting] = useState(false)
  async function tryMail() {
    setErr(''); setOkm(''); if (demo) return setErr('Le test marche dans ta version installée.'); if (!localToken() && !store.mail) return setErr('Relie le lanceur local ou installe la fonction mail, dans Réglages, Mail.')
    setTesting(true); const q: MailCall = { op: 'test', host: (c.host ?? '').trim(), port: 993, user: c.login || handle.trim(), pass: c.password ?? '', ...(c.smtp && { smtp: c.smtp.trim(), smtpPort: +(c.smtpPort || 465) }) }
    try { const a = localToken() ? await local<MailAnswer>('mail', q) : await store.mail!(q); setOkm(`Connexion réussie. ${a.note ?? ''}`) } catch (x) { setErr((x as Error).message) } finally { setTesting(false) }
  }
  async function pair() {
    try { set(await sshPair(label.trim().replace(/[^\w.@-]+/g, '-') || 'yv-pro').then(k => ({ publicKey: k.publicKey, password: k.privateKey }))); toast('Nouvelle paire de clés créée') } catch { setErr('Ce navigateur ne sait pas créer de clé Ed25519. Mets-le à jour ou colle une clé existante.') }
  }
  return <Modal wide guard icon={TYPES[t].icon} sub="Chiffré dans ton navigateur avant d’être enregistré" title={item ? 'Modifier l’accès' : 'Nouvel accès'} onClose={onClose}>{ask && <UnlockModal onClose={() => setAsk(false)} />}<form onSubmit={submit} noValidate autoComplete="off">
    {!item && <div className="field"><div className="kinds">{(Object.keys(TYPES) as SecretType[]).map(k => { const I = TYPES[k].icon; return <button type="button" key={k} aria-pressed={k === t} onClick={() => setT(k)}><I size={22} aria-hidden />{TYPES[k].label}</button> })}</div></div>}
    {demo && <p className="warn">Démonstration : pas de vraie clé ici.</p>}
    <div className="cols"><div className="field"><label htmlFor={id + 'l'}>Nom</label><input id={id + 'l'} autoFocus placeholder={TYPES[t].ex} value={label} onChange={e => setLabel(e.target.value)} /></div>
      {item?.id.startsWith('sn-') ? <p className="quiet field">Projet, réseau et nom du compte se changent dans la page Réseaux sociaux.</p> : <div className="field"><span className="lab">Projet</span><ProjectSelect value={pid} onChange={setPid} /></div>}
      {t === 'social' && <div className="field"><label htmlFor={id + 'n'}>Réseau</label><select id={id + 'n'} value={net} onChange={e => setNet(e.target.value)}>{Object.entries(NETS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></div>}
      {pub && <div className="field"><label htmlFor={id + 'h'}>{t === 'mail' ? 'Adresse e-mail' : 'Nom du compte'}</label><input id={id + 'h'} type={t === 'mail' ? 'email' : 'text'} placeholder={t === 'mail' ? 'contact@monsite.fr' : '@moncompte'} value={handle} onChange={e => { setHandle(e.target.value); const d = e.target.value.split('@')[1]?.toLowerCase(), h = d && HOSTS.find(x => x[1].test(d)); if (t === 'mail' && h && !c.host) set({ host: h[2], port: '993', smtp: h[3], smtpPort: h[4] }) }} />{t === 'mail' && /@(outlook|hotmail|live|msn)\./i.test(handle) && <small className="err">Microsoft refuse maintenant les mots de passe en IMAP pour ces adresses. Ouvre-la dans Outlook, ou fais suivre ses mails vers une autre boîte.</small>}</div>}
      {t === 'mail' && <div className="field full"><span className="lab">Hébergeur de la boîte</span><div className="chips">{HOSTS.map(h => <button type="button" key={h[0]} className="chip" aria-pressed={c.host === h[2]} onClick={() => set({ host: h[2], port: '993', smtp: h[3], smtpPort: h[4] })}>{h[0]}</button>)}</div></div>}
      <div className="field" hidden={pub}><label htmlFor={id + 'e'}>Environnement</label><select id={id + 'e'} value={env} onChange={e => setEnv(e.target.value)}><option value="">Tous</option>{Object.entries(ENVS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
      <div className="field"><label htmlFor={id + 'x'}>À renouveler le</label><input id={id + 'x'} type="date" value={expires} onChange={e => setExpires(e.target.value)} /></div></div>
    {t === 'ssh' && <div className="field"><button type="button" className="btn ghost" onClick={pair}><RefreshCw size={17} />Créer une nouvelle paire de clés</button><small>Fabriquée dans ton navigateur (Ed25519). Colle ensuite la clé publique sur le serveur ou dans GitHub.</small></div>}
    <div className="cols">{fields.map(f => { const x = id + f.key, props = { id: x, value: c[f.key] ?? '', onChange: (e: { target: { value: string } }) => set({ [f.key]: e.target.value }) }, open = !f.secret || show[f.key]
      return <div className={f.half ? 'field' : 'field full'} key={f.key}><label htmlFor={x}>{f.label}</label>
        {f.select ? <select {...props}>{Object.entries(f.select).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select> : <div className="with">{f.area ? <textarea {...props} rows={f.secret ? 4 : 2} spellCheck={false} className={f.key === 'note' ? '' : open ? 'pw' : 'pw veil'} /> : <input {...props} className={f.secret ? 'pw' : ''} type={open ? 'text' : 'password'} autoComplete={f.secret ? 'new-password' : 'off'} />}
          {f.secret && <IconBtn icon={open ? EyeOff : Eye} label={(open ? 'Masquer ' : 'Afficher ') + f.label.toLowerCase()} onClick={() => setShow(s => ({ ...s, [f.key]: !open }))} />}{f.gen && <IconBtn icon={RefreshCw} label="Générer un mot de passe" onClick={() => { set({ [f.key]: generate() }); setShow(s => ({ ...s, [f.key]: true })) }} />}</div>}
        {f.hint && <small>{f.hint}</small>}</div> })}</div>
    <p className="quiet">Le nom, le type, le projet, l’environnement, la date et le compte public restent lisibles pour la recherche et les rappels. Tout le reste est chiffré.</p>
    {err && <small className="err" role="alert">{err}</small>}
    {okm && <p className="okline" role="status">{okm}</p>}<footer>{t === 'mail' && <button type="button" className="btn ghost" disabled={testing || !c.host || !c.password} onClick={tryMail}>{testing ? 'Test…' : 'Tester la connexion'}</button>}<button type="button" className="btn ghost" onClick={onClose}>Annuler</button><button className="btn">{item ? 'Enregistrer' : 'Ajouter au coffre'}</button></footer>
  </form></Modal>
}

/** Actions de copie proposées en premier selon le type */
function quick(t: SecretType, c: Clear): [string, string, boolean][] {
  const l: [string, string, boolean][] = t === 'login' || t === 'mail' ? [['Identifiant', c.login, false], ['Mot de passe', c.password, true]]
    : t === 'social' ? [['Identifiant', c.login, false], ['Mot de passe', c.password, true], ['E-mail associé', c.mail, false]]
    : t === 'api' ? [['Clé', c.password, true], ...(c.var ? [['Ligne .env', `${c.var}=${c.password}`, true] as [string, string, boolean]] : [])]
    : t === 'ssh' ? [['Commande ssh', sshCommand(c), false], ['Clé publique', c.publicKey, false], ['Clé privée', c.password, true]]
    : t === 'supabase' ? [['Variables .env', c.host && c.publicKey ? `VITE_SUPABASE_URL=${c.host}\nVITE_SUPABASE_PUBLISHABLE_KEY=${c.publicKey}` : '', false], ['Clé secrète', c.password, true], ['Mot de passe de la base', c.dbpass, true]]
    : t === 'bdd' ? [['Adresse de connexion', dbUrl(c), true], ['Mot de passe', c.password, true]] : [['Contenu', c.password, true]]
  return l.filter(x => x[1])
}
function Row({ s, c, hideTag }: { s: Secret; c?: Clear | null; hideTag?: boolean }) {
  const { remove } = useApp(), copy = useCopy(), t = typeOf(s), T = TYPES[t], now = today()
  const [open, setOpen] = useState(false), [show, setShow] = useState<Record<string, boolean>>({}), [edit, setEdit] = useState<Clear | null>(null), [del, setDel] = useState(false)
  useEffect(() => { if (!Object.values(show).some(Boolean)) return; const x = setTimeout(() => setShow({}), 20_000); return () => clearTimeout(x) }, [show])
  const url = safeUrl(c?.url) ?? profileUrl(s)
  return <li className="secret"><div className="line"><span className="sicon" aria-hidden><ServiceIcon host={t === 'supabase' ? 'supabase.com' : t === 'social' && s.net ? new URL(NETS[s.net][1]).hostname : t === 'login' || t === 'api' ? hostOf(c?.url) || undefined : undefined} icon={T.icon} size={20} /></span>
    <div className="main"><b>{url ? <a href={url} target="_blank" rel="noopener noreferrer">{s.label}</a> : s.label}</b><small>{s.net ? NETS[s.net][0] : T.label}{s.handle && s.handle !== s.label && ` ${s.handle}`}{s.env && `, ${ENVS[s.env].toLowerCase()}`}{s.expires && <span className={s.expires <= addDays(now, 14) ? 'err' : ''}>, à renouveler le {day(s.expires)}</span>}</small>{c === null && <small className="err">Illisible avec cette clé</small>}</div>
    {!hideTag && <Tag id={s.projectId} />}{c && <div className="qs">{url && c.password && (t === 'login' || t === 'supabase') && <a className="btn sm" href={url} target="_blank" rel="noopener noreferrer" title="Ouvre la page et copie l’identifiant" onClick={() => { if (c.login) copy(c.login, 'Identifiant') }}><LogIn size={15} aria-hidden />Se connecter</a>}{quick(t, c).map(([l, v, w]) => <button key={l} className="btn ghost sm" aria-label={`Copier : ${l}, ${s.label}`} onClick={() => copy(v, l, w)}><Copy size={15} aria-hidden />{l}</button>)}</div>}
    <span className="acts">{c && <button className={open ? 'icon turned' : 'icon'} aria-expanded={open} aria-label={'Détails de ' + s.label} onClick={() => { setOpen(!open); setShow({}) }}><ChevronDown size={18} /></button>}{c && <IconBtn icon={Pencil} label={'Modifier ' + s.label} onClick={() => setEdit(c)} />}<IconBtn icon={Trash2} label={'Supprimer ' + s.label} danger onClick={() => setDel(true)} /></span></div>
    {open && c && <dl className="detail">{T.fields.filter(f => c[f.key]).map(f => <div key={f.key}><dt>{f.label}</dt><dd><span className={f.key === 'note' ? 'pre' : 'pw pre'}>{f.secret && !show[f.key] ? '••••••••••••' : c[f.key]}</span>{f.secret && <IconBtn icon={show[f.key] ? EyeOff : Eye} label={`${show[f.key] ? 'Masquer' : 'Afficher'} ${f.label.toLowerCase()} de ${s.label}`} onClick={() => setShow(o => ({ ...o, [f.key]: !o[f.key] }))} />}<IconBtn icon={Copy} label={`Copier ${f.label.toLowerCase()} de ${s.label}`} onClick={() => copy(c[f.key], f.label, f.secret)} /></dd></div>)}</dl>}
    {edit && <SecretForm item={s} clear={edit} onClose={() => setEdit(null)} />}
    {del && <Confirm title="Supprimer cet accès ?" text={`« ${s.label} » sera supprimé du coffre. Pense aussi à le révoquer chez le fournisseur s’il n’est plus utilisé.`} action="Supprimer" onYes={() => remove([['secrets', s.id], ...(t === 'mail' ? [['sync', 'ml-' + s.id]] : s.id.startsWith('cx-stripe-') ? [['sync', 'st-' + s.id.slice(10)]] : []) as [Coll, string][]], 'Supprimé')} onClose={() => setDel(false)} />}
  </li>
}
/** Déchiffre les accès affichés ; vide dès que le coffre se ferme */
export function useClear(rows: Secret[]) {
  const { vault } = useApp(), [m, setM] = useState<Record<string, Clear | null>>({}), sig = rows.map(r => r.id + r.iv).join()
  useEffect(() => { let on = true; if (!vault) { setM({}); return } Promise.all(rows.map(async s => [s.id, await unseal(vault, s).catch(() => null)] as const)).then(l => on && setM(Object.fromEntries(l))); return () => { on = false } }, [vault, sig])
  return vault ? m : {}
}
/** Points faibles du coffre, calculés dans le navigateur */
export function weakSpots(rows: Secret[], clear: Record<string, Clear | null>, now: string) {
  const out: string[] = [], seen = new Map<string, string[]>()
  for (const s of rows) {
    const c = clear[s.id], t = typeOf(s)
    if (s.expires && s.expires < now) out.push(`${s.label} aurait dû être renouvelé`)
    if (!c?.password) continue
    if (['login', 'bdd', 'social'].includes(t) && c.password.length < 12) out.push(`${s.label} : mot de passe trop court`)
    if (['login', 'bdd', 'social', 'mail'].includes(t)) seen.set(c.password, [...seen.get(c.password) ?? [], s.label])
    if ((t === 'api' || t === 'ssh') && !s.expires && s.createdAt.slice(0, 10) < addDays(now, -365)) out.push(`${s.label} a plus d’un an`)
  }
  for (const l of seen.values()) if (l.length > 1) out.push(`Même mot de passe pour ${l.join(' et ')}`)
  return out
}
export function SecretList({ projectId, audit, quiet }: { projectId?: string; audit?: boolean; quiet?: boolean }) {
  const { data, vault } = useApp(), [add, setAdd] = useState(false), [ask, setAsk] = useState(false), [type, setType] = useState('all'), [q, setQ] = useState('')
  const mine = data.secrets.filter(s => !projectId || s.projectId === projectId), here = (Object.keys(TYPES) as SecretType[]).filter(k => mine.some(s => typeOf(s) === k))
  const cur = type !== 'all' && here.includes(type as SecretType) ? type : 'all', rows = mine.filter(s => (cur === 'all' || typeOf(s) === cur) && `${s.label} ${s.handle ?? ''} ${data.projects.find(p => p.id === s.projectId)?.name ?? ''}`.toLowerCase().includes(q.trim().toLowerCase())).sort((a, b) => a.label.localeCompare(b.label)), clear = useClear(mine), spots = vault && audit ? weakSpots(mine, clear, today()) : []
  return <>{audit && vault && mine.length > 0 && <section className="card spots"><h2>{spots.length ? `${spots.length} point${spots.length > 1 ? 's' : ''} à corriger` : 'Rien à corriger'}</h2>{spots.length ? <ul className="mini">{spots.map(s => <li key={s}>{s}</li>)}</ul> : <p className="quiet">Aucun mot de passe court ou répété, aucune clé dépassée.</p>}</section>}
    <div className="tools">{here.length > 1 ? <Segment label="Type d’accès" value={cur} onChange={setType} options={{ all: 'Tout', ...Object.fromEntries(here.map(k => [k, TYPES[k].many])) }} /> : <p className="lead">{vault ? '' : mine.length ? `${mine.length} accès, coffre verrouillé.` : 'Coffre verrouillé.'}</p>}
      {vault ? <button className="btn" onClick={() => setAdd(true)}><Plus size={17} />Nouvel accès</button> : !quiet && <button className="btn" onClick={() => setAsk(true)}><Lock size={17} />Ouvrir le coffre</button>}</div>
    {mine.length > 6 && <div className="field"><input type="search" aria-label="Filtrer les accès" placeholder="Filtrer par nom, compte ou projet" value={q} onChange={e => setQ(e.target.value)} /></div>}
    {rows.length ? <ul className="rows">{rows.map(s => <Row key={s.id} s={s} c={clear[s.id]} hideTag={!!projectId} />)}</ul> : q ? <Empty>Aucun accès pour « {q} ».</Empty> : <Empty>Mots de passe, clés API, clés SSH, bases de données, fichiers .env : range-les ici, chiffrés.</Empty>}
    {add && <SecretForm projectId={projectId} type={cur === 'all' ? undefined : cur as SecretType} onClose={() => setAdd(false)} />}{ask && <UnlockModal onClose={() => setAsk(false)} />}</>
}
/** Un seul accès, ouvert depuis la recherche */
export function SecretModal({ id, onClose }: { id: string; onClose(): void }) {
  const { data, vault } = useApp(), s = data.secrets.find(x => x.id === id), clear = useClear(s ? [s] : [])
  if (!s) return null
  return <Modal wide title={s.label} onClose={onClose}>{vault ? <ul className="solo"><Row s={s} c={clear[s.id]} /></ul> : <Unlock bare />}</Modal>
}
function ChangeMaster({ onClose }: { onClose(): void }) {
  const { data, store, setVault, toast } = useApp(), { meta } = useVaultGate(), id = useId()
  const [v, setV] = useState(['', '', '']), [full, setFull] = useState(false), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr('')
    if (v[1].length < MIN) return setErr(`${MIN} caractères au minimum`)
    if (v[1] !== v[2]) return setErr('Les deux saisies sont différentes')
    setBusy(true)
    let old: CryptoKey
    try { old = await openVault(v[0], meta!) } catch { setBusy(false); return setErr('Mot de passe actuel incorrect') }
    try {
      if (!full) await store.rekey(await changeMaster(v[0], v[1], meta!), [], meta!.ct)
      else {
        if (data.secrets.length > 450) throw new Error('Trop d’accès pour tout rechiffrer d’un coup.')
        const n = await createVault(v[1]), l = await Promise.all(data.secrets.map(async s => ({ ...s, ...await seal(n.key, s.id, await unseal(old, s)) })))
        await store.rekey(n.meta, l, meta!.ct); setVault(n.key)
      }
      toast('Mot de passe maître changé'); onClose()
    } catch (x) { setErr(x instanceof DOMException ? 'Un accès est illisible : rien n’a été changé. Supprime-le puis recommence.' : (x as Error).message) } finally { setBusy(false) }
  }
  return <Modal guard title="Changer le mot de passe maître" onClose={onClose}><form onSubmit={submit} noValidate>{['Actuel', 'Nouveau', 'Nouveau, encore une fois'].map((l, i) => <div className="field" key={l}><label htmlFor={id + i}>{l}</label><input id={id + i} type="password" autoComplete={i ? 'new-password' : 'current-password'} value={v[i]} onChange={e => setV(o => o.map((x, j) => j === i ? e.target.value : x))} /></div>)}<div className="field"><label className="switch"><input type="checkbox" role="switch" checked={full} onChange={e => setFull(e.target.checked)} />Quelqu’un connaît peut-être l’ancien</label><small>Rechiffre tous les accès avec une nouvelle clé. Pense aussi à changer les mots de passe eux-mêmes chez les fournisseurs.</small></div>{err && <small className="err" role="alert">{err}</small>}<footer><button type="button" className="btn ghost" onClick={onClose}>Annuler</button><button className="btn" disabled={busy}>{busy ? 'Chiffrement…' : 'Changer'}</button></footer></form></Modal>
}
export function VaultPage() {
  const { data, vault, setVault, go } = useApp(), { meta } = useVaultGate(), [chg, setChg] = useState(false), n = (k: SecretType) => data.secrets.filter(s => typeOf(s) === k).length, soon = data.secrets.filter(s => s.expires && s.expires <= addDays(today(), 30))
  return <><header className="page"><div><h1>Accès et clés</h1><p className="lead">{vault ? 'Coffre ouvert. Il se referme après 5 minutes sans activité.' : 'Coffre verrouillé.'}</p></div>{vault && <div className="btns"><button className="btn ghost" onClick={() => go('reglages/sauvegarde')}>Sauvegarder</button><button className="btn ghost" onClick={() => setChg(true)}>Changer le mot de passe maître</button><button className="btn" onClick={() => setVault(null)}><Lock size={16} />Verrouiller</button></div>}</header>
    {!vault ? <div className="vaultgate"><section className="card gatecard"><Unlock /></section><section className="card"><header><h2>{data.secrets.length ? 'Dans ton coffre' : 'Ce que tu peux y ranger'}</h2></header><ul className="vtypes">{(Object.keys(TYPES) as SecretType[]).map(k => { const I = TYPES[k].icon; return <li key={k}><span className="sicon"><I size={18} aria-hidden /></span><span className="grow"><b>{TYPES[k].many}</b><small>{TYPES[k].ex}</small></span>{n(k) > 0 && <span className="pill">{n(k)}</span>}</li> })}</ul>{soon.length > 0 && <p className="miss"><b>À renouveler</b>{soon.map(s => s.label).join(', ')}</p>}<p className="quiet end">Tout est chiffré ici, dans ton navigateur, avant l’envoi. Firebase, YAK et tes agents ne voient jamais tes mots de passe.</p></section></div>
      : <><section className="card figures gapb"><div><span>Accès</span><b>{data.secrets.length}</b></div><div><span>Projets couverts</span><b>{new Set(data.secrets.map(s => s.projectId).filter(Boolean)).size} sur {data.projects.length}</b></div><div><span>À renouveler sous 30 jours</span><b className={soon.length ? 'err' : ''}>{soon.length}</b></div></section><SecretList audit /></>}
    {!vault && meta && data.secrets.length > 0 && <div className="gapt"><SecretList quiet /></div>}{chg && <ChangeMaster onClose={() => setChg(false)} />}</>
}
