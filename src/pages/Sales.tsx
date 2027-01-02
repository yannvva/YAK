import { useEffect, useId, useState, type FormEvent } from 'react'
import { ShoppingBag, Lock, RefreshCw } from 'lucide-react'
import { useApp } from '../ctx'
import { Card } from '../parts'
import { Confirm, day, Empty, Modal, ProjectSelect, Segment } from '../ui'
import { UnlockModal } from './Unlock'
import { KeyDoor } from './KeyDoor'
import { AccessModal } from './Acces'
import { seal, unseal } from '../lib/vault'
import { cash, isReadKey, readSales, REASON } from '../lib/stripe'
import { ago, today } from '../lib/logic'
import type { Project, Sales } from '../types'
import { book, bookProducts, DayBars, keyId, salesOf, useStripe } from '../bits'

const STALE = 15 * 60_000
/** Colle une clé Stripe pour un projet : vérifiée chez Stripe, puis chiffrée dans le coffre */
export function StripeKeyForm({ project: p0, start = '', onDone, onCancel }: { project?: Project; start?: string; onDone(p: Project): void; onCancel(): void }) {
  const { data, vault, save, toast, store, demo, access } = useApp(), [pid, setPid] = useState(p0?.id ?? ''), [v, setV] = useState(start), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [ask, setAsk] = useState(false), uid = useId()
  async function submit(e: FormEvent) {
    e.preventDefault(); e.stopPropagation(); setErr(''); const k = v.trim(), p = p0 ?? data.projects.find(x => x.id === pid)
    if (!p) return setErr('Choisis le projet qui vend avec cette clé'); if (!access(p.id).mine) return setErr('Seul le propriétaire de ce projet peut relier Stripe')
    if (/^sk_/.test(k)) return setErr('C’est une clé à accès complet : elle peut déplacer de l’argent. Crée une clé en lecture seule, qui commence par rk_.'); if (/^pk_/.test(k)) return setErr('C’est la clé publique : elle ne peut rien lire. Il faut une clé qui commence par rk_.')
    if (!isReadKey(k)) return setErr('Une clé en lecture seule commence par rk_live_ ou rk_test_')
    if (demo) return setErr('La liaison marche dans ta version installée, avec ta base de données'); if (!vault) return setAsk(true)
    const id = keyId(p); setBusy(true)
    try { const sales = await readSales(k); save('secrets', { id, type: 'api', projectId: p.id, label: `Stripe ${p.name}`, ...await seal(vault, id, { password: k }), createdAt: new Date().toISOString() }, `Stripe relié à ${p.name}`); await store.save('sync', { id: 'st-' + p.id, projectId: p.id, at: new Date().toISOString(), sales }); toast(`Stripe relié à ${p.name}`); onDone(p) } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  return <><form onSubmit={submit} noValidate><KeyDoor host="stripe.com" name="Stripe" page="https://dashboard.stripe.com/apikeys/create" match={/^rk_(live|test)_\w{8,}$/} onKey={k => { setV(k); setErr('') }} /><ol className="steps"><li>Nomme la clé YAK, avec des <b>droits personnalisés</b>. Jamais l’accès complet.</li><li>Mets « Lecture » sur <b>Charges</b>, <b>Checkout Sessions</b>, <b>Invoices</b>, <b>Balance</b>, <b>Balance transactions</b>, <b>Disputes</b> et <b>Subscriptions</b>. Laisse tout le reste sur « Aucun ».</li><li>Copie la clé et reviens : YAK la reprend. Elle commence par rk_.</li></ol>
    {!p0 && <div className="field"><label htmlFor={uid + 'p'}>Projet</label><ProjectSelect id={uid + 'p'} value={pid} onChange={setPid} none="Choisir un projet" /></div>}
    <div className="field"><label htmlFor={uid}>Clé Stripe en lecture seule</label><input id={uid} type="password" className="pw" autoComplete="off" placeholder="rk_live_…" value={v} onChange={e => setV(e.target.value)} /><small>Chiffrée dans ton coffre. Elle ne part que vers Stripe.</small></div>{err && <p className="err" role="alert">{err}</p>}<footer><button type="button" className="btn ghost" onClick={onCancel}>Annuler</button><button className="btn" disabled={!v || busy}>{busy ? 'Vérification chez Stripe…' : 'Relier'}</button></footer></form>{ask && <UnlockModal onClose={() => setAsk(false)} />}</>
}
const KeyForm = ({ p, onClose }: { p: Project; onClose(): void }) => <Modal icon={ShoppingBag} title={`Relier Stripe à ${p.name}`} onClose={onClose}><StripeKeyForm project={p} onDone={onClose} onCancel={onClose} /></Modal>
/** Report automatique dans Argent : par mois, ou par produit avec les vrais intitulés */
export function StripeAuto({ p }: { p: Project }) {
  const { data, demo, save, store, toast, vault } = useApp(), [busy, setBusy] = useState(false), [ask, setAsk] = useState(false), mode = !p.stripeBook ? 'non' : p.stripeBy === 'produit' ? 'produit' : 'mois', s = salesOf(data.sync, p)?.sales
  async function set(m: string) {
    if (m === mode) return; if (m === 'produit' && !vault && !demo) return setAsk(true)
    const n = { ...p, stripeBook: m === 'non' ? undefined : true, stripeBy: m === 'produit' ? 'produit' as const : undefined }; save('projects', n, m === 'non' ? 'Report arrêté, les lignes déjà écrites restent' : 'Report réglé'); if (demo || m === 'non') return
    setBusy(true)
    try { if (m === 'produit') { const k = data.secrets.find(x => x.id === keyId(p)); if (k && vault) { const r = await bookProducts(n, (await unseal(vault, k)).password, data.money, store, today().slice(0, 4) + '-01'); toast(r.live ? 'Ventes de l’année écrites par produit' : 'Clé de test : rien n’est écrit dans Argent') } }
      else { const old = data.money.filter(x => new RegExp(`^stripe-${p.id}-(p[a-z0-9]+|f)-`).test(x.id)); if (old.length) await store.remove(old.map(x => ['money', x.id])); if (s) book(n, s, save) } } catch (e) { toast((e as Error).message, true) } finally { setBusy(false) }
  }
  return <div className="autobook"><span className="lab">Écrire les ventes toutes seules dans Argent</span><Segment label="Report automatique des ventes" value={mode} onChange={set} options={{ produit: 'Par produit', mois: 'Total du mois', non: 'Non' }} /><small>{busy ? 'Lecture chez Stripe…' : mode === 'produit' ? 'Une ligne par produit et par mois, avec le vrai intitulé, et une ligne pour les frais Stripe.' : mode === 'mois' ? 'Une seule ligne « Ventes Stripe » par mois, sans les frais.' : 'Rien ne s’écrit tout seul : choisis les ventes à ajouter.'}</small>{ask && <UnlockModal onClose={() => setAsk(false)} />}</div>
}
const localDay = (at: string) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
function trend(s: Sales) { if (s.partial || s.prev30 <= 0) return null; const t = Math.round((s.d30 / s.prev30 - 1) * 100); return { t, text: `${t > 0 ? '+' : t < 0 ? '−' : ''}${Math.abs(t)} % par rapport aux 30 jours d’avant` } }
const ST: Record<string, [string, string]> = { succeeded: ['Payé', 'good'], failed: ['Échoué', 'bad'], pending: ['En attente', 'warn'] }
export function SalesPage({ p }: { p: Project }) {
  const { data, demo, toast, remove } = useApp(), g = useStripe(), [step, setStep] = useState<'' | 'unlock' | 'key' | 'off'>(''), [ask, setAsk] = useState(false), [door, setDoor] = useState(false), sy = salesOf(data.sync, p), s = sy?.sales, has = g.has(p), tr = s && trend(s), fresh = !!sy && localDay(sy.at) === today()
  useEffect(() => { if (has && !g.locked && (!sy || Date.now() - +new Date(sy.at) > STALE)) g.sync(p, true) }, [has, g.locked])
  useEffect(() => { if (step === 'unlock' && !g.locked) setStep('key') }, [g.locked, step])
  const link = () => demo ? toast('La liaison marche dans ta version installée') : setStep(g.locked ? 'unlock' : 'key')
  return <>{!has ? <section className="card repo0"><h2>Relie Stripe</h2><p className="quiet">Tes vraies ventes, les remboursements et les litiges à traiter, lus directement chez Stripe. La clé est en lecture seule et reste chiffrée dans ton coffre.</p><div className="btns"><button className="btn" onClick={() => setDoor(true)}>Chercher dans mes projets</button><button className="btn ghost" onClick={link}>Coller une clé</button></div>{door && <AccessModal only="stripe" pid={p.id} onClose={() => setDoor(false)} />}</section> : <>
    <div className="tools"><p className="lead">{sy ? `Lu chez Stripe ${ago(sy.at)}` : 'Pas encore lu'}{s && !s.live && <span className="pill warn">Mode test</span>}</p><div className="btns"><button className="btn ghost" onClick={link}>Changer la clé</button><button className="btn" disabled={g.busy[p.id]} onClick={() => g.locked && !demo ? setAsk(true) : g.sync(p)}>{g.locked && !demo ? <Lock size={17} /> : <RefreshCw size={17} />}{g.busy[p.id] ? 'Lecture…' : g.locked && !demo ? 'Ouvrir le coffre' : 'Actualiser'}</button></div></div>
    {sy?.error && <p className="err" role="alert">{sy.error}</p>}{!s ? <Empty>Actualise pour lire tes ventes.</Empty> : <div className="grid12">
      <section className="card s12 figures"><div><span>Ventes, 30 jours</span><b>{cash(s.d30, s.currency)}</b><small>{tr ? tr.text : `${s.n30} paiement${s.n30 > 1 ? 's' : ''}`}</small></div><div><span>Aujourd’hui</span><b>{fresh ? cash(s.today, s.currency) : '—'}</b>{!fresh && <small>actualise pour voir</small>}</div><div><span>Panier moyen</span><b>{s.basket ? cash(s.basket, s.currency) : '—'}</b><small>{s.n30} paiement{s.n30 > 1 ? 's' : ''}</small></div><div><span>Solde disponible</span><b>{s.available === null ? '—' : cash(s.available, s.currency)}</b>{!!s.pending && <small>{cash(s.pending, s.currency)} en attente</small>}</div></section>
      <Card title="Ventes par jour" span={7}><DayBars days={s.days} from={s.from} currency={s.currency} /><p className="quiet end">Remboursements déduits, frais Stripe non déduits.{s.partial && ' Lecture limitée aux 2 000 derniers paiements : les totaux sont incomplets.'}{s.others && ` Seules les ventes en ${s.currency.toUpperCase()} sont comptées.`}</p></Card>
      <Card title="À traiter" span={5}>{s.disputes.length ? <ul className="mini">{s.disputes.map(d => <li key={d.id}><a className="grow" href={'https://dashboard.stripe.com/disputes/' + d.id} target="_blank" rel="noopener noreferrer">Litige : {REASON[d.reason] ?? 'motif à voir'}<small>{cash(d.amount, d.currency)}{d.due && `, réponse avant le ${day(d.due)}`}</small></a><span className="pill bad">À répondre</span></li>)}</ul> : <p className="quiet">Aucun litige à traiter.</p>}<dl className="plain"><div><dt>Remboursé, 30 jours</dt><dd>{cash(s.refunds30, s.currency)}</dd></div><div><dt>Paiements échoués, 30 jours</dt><dd>{s.failed30}</dd></div>{s.subs !== null && <div><dt>Abonnés actifs</dt><dd>{s.subs}{s.moreSubs && '+'}</dd></div>}</dl></Card>
      <Card title="Derniers paiements" span={12}>{s.recent.length ? <ul className="mini">{s.recent.map(c => <li key={c.id}><a className="grow" href={'https://dashboard.stripe.com/payments/' + c.id} target="_blank" rel="noopener noreferrer">{c.what || 'Paiement'}<small>{ago(c.at)}{c.refunded > 0 && `, ${cash(c.refunded, c.currency)} remboursés`}</small></a><span className={'pill ' + (ST[c.status]?.[1] ?? '')}>{ST[c.status]?.[0] ?? c.status}</span><b>{cash(c.amount, c.currency)}</b></li>)}</ul> : <p className="quiet">Aucun paiement sur la période.</p>}</Card></div>}
    <div className="card set booking"><StripeAuto p={p} /><p>Mis à jour à chaque lecture. Ne saisis pas ces ventes à la main en plus.</p><button className="link red" onClick={() => demo ? link() : setStep('off')}>Déconnecter Stripe</button></div></>}
    {step === 'unlock' && g.locked && <UnlockModal onClose={() => setStep(x => x === 'unlock' ? '' : x)} />}{step === 'key' && <KeyForm p={p} onClose={() => setStep('')} />}{ask && <UnlockModal onClose={() => setAsk(false)} />}
    {step === 'off' && <Confirm title="Déconnecter Stripe ?" text="YAK oublie la clé et les chiffres lus. Supprime aussi la clé dans Stripe." action="Déconnecter" onYes={() => remove([['secrets', keyId(p)], ['sync', 'st-' + p.id]], 'Stripe déconnecté')} onClose={() => setStep('')} />}</>
}
