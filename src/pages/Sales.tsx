import { useEffect, useState, type FormEvent } from 'react'
import { ExternalLink, Lock, RefreshCw } from 'lucide-react'
import { useApp } from '../ctx'
import { Card } from '../parts'
import { Confirm, day, Empty, Modal } from '../ui'
import { UnlockModal } from './Vault'
import { seal, unseal } from '../lib/vault'
import { cash, isReadKey, readSales, REASON } from '../lib/stripe'
import { addDays, ago, monthRange, today } from '../lib/logic'
import type { Money, Project, Sales, Sync } from '../types'

const keyId = (p: Project) => 'cx-stripe-' + p.id, STALE = 15 * 60_000
export const salesOf = (l: Sync[], p: Project) => l.find(s => s.id === 'st-' + p.id)
export function useStripe() {
  const { data, vault, store, demo, toast, save } = useApp(), [busy, setBusy] = useState<Record<string, boolean>>({})
  async function sync(p: Project, quiet?: boolean) {
    const s = data.secrets.find(x => x.id === keyId(p))
    if (demo) { if (!quiet) toast('Les ventes réelles s’affichent dans ta version installée'); return }
    if (!s || !vault) return
    setBusy(b => ({ ...b, [p.id]: true }))
    const base = { id: 'st-' + p.id, projectId: p.id, at: new Date().toISOString() }
    try {
      const sales = await readSales((await unseal(vault, s)).password, fetch, Date.now(), p.stripeBook ? lastBooked(data.money, p) : '')
      await store.save('sync', { ...base, sales })
      if (p.stripeBook) book(p, sales, save)
    } catch (e) { if (!quiet) toast((e as Error).message, true); const old = salesOf(data.sync, p); if (navigator.onLine) store.save('sync', { ...base, at: old?.sales ? old.at : base.at, sales: old?.sales, error: (e as Error).message }).catch(() => {}) } finally { setBusy(b => ({ ...b, [p.id]: false })) }
  }
  return { busy, sync, locked: !vault, has: (p: Project) => demo ? !!salesOf(data.sync, p) : data.secrets.some(x => x.id === keyId(p)) }
}
/** Dernier mois déjà reporté : la lecture repart de là pour ne sauter aucun mois */
const lastBooked = (l: Money[], p: Project) => l.filter(m => m.id.startsWith(`stripe-${p.id}-`)).map(m => m.id.slice(-7)).sort().pop() ?? ''
/** Une ligne par mois dans Argent, réécrite à chaque lecture : jamais de doublon */
function book(p: Project, s: Sales, save: ReturnType<typeof useApp>['save']) {
  if (s.currency !== 'eur' || s.partial || !s.live) return
  const cur = today().slice(0, 7)
  for (const m of Object.keys(s.months)) save('money', { id: `stripe-${p.id}-${m}`, label: 'Ventes Stripe', projectId: p.id, kind: 'income', amount: Math.max(0, s.months[m]), date: m === cur ? today() : monthRange(m)[1], repeat: 'none', createdAt: new Date().toISOString() })
}
export function DayBars({ days, from, currency }: { days: number[]; from: string; currency: string }) {
  const [at, setAt] = useState<number | null>(null), top = Math.max(1, ...days), sum = days.reduce((a, b) => a + b, 0)
  return <div className="daybars"><div className="wbars" onPointerLeave={() => setAt(null)} role="img" aria-label={`Ventes des ${days.length} derniers jours : ${cash(sum, currency)} au total, ${cash(top, currency)} le meilleur jour`}>{days.map((v, i) => <span key={i} onPointerEnter={() => setAt(i)}><i style={{ height: `${Math.max(0, v) / top * 100}%` }} /></span>)}</div><p className="ends">{at === null ? <><span>{day(from)}</span><span>aujourd’hui</span></> : <span>{day(addDays(from, at))} : {cash(days[at], currency)}</span>}</p></div>
}
function KeyForm({ p, onClose }: { p: Project; onClose(): void }) {
  const { vault, save, toast, store } = useApp(), [v, setV] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false)
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(''); const k = v.trim(), id = keyId(p)
    if (/^sk_/.test(k)) return setErr('C’est une clé complète : elle peut déplacer de l’argent. Crée une clé limitée, qui commence par rk_.')
    if (!isReadKey(k)) return setErr('Une clé limitée Stripe commence par rk_live_ ou rk_test_')
    if (!vault) return setErr('Le coffre s’est refermé')
    setBusy(true)
    try { const sales = await readSales(k); save('secrets', { id, type: 'api', projectId: p.id, label: `Stripe ${p.name}`, ...await seal(vault, id, { password: k }), createdAt: new Date().toISOString() }, 'Stripe relié'); await store.save('sync', { id: 'st-' + p.id, projectId: p.id, at: new Date().toISOString(), sales }); toast('Stripe relié'); onClose() } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  return <Modal title={`Relier Stripe à ${p.name}`} onClose={onClose}><form onSubmit={submit} noValidate><ol className="steps"><li><a className="link" href="https://dashboard.stripe.com/apikeys" target="_blank" rel="noopener noreferrer">Ouvre les clés API de Stripe <ExternalLink size={15} aria-hidden /></a> et crée une clé avec des droits personnalisés.</li><li>Mets « Lecture » sur <b>Charges</b>, <b>Disputes</b>, <b>Balance</b> et <b>Subscriptions</b>. Laisse tout le reste sur « Aucun ».</li><li>Colle ici la clé, qui commence par rk_.</li></ol>
    <div className="field"><label htmlFor="sk">Clé limitée Stripe</label><input id="sk" type="password" className="pw" autoComplete="off" value={v} onChange={e => setV(e.target.value)} /></div>{err && <small className="err" role="alert">{err}</small>}<footer><button type="button" className="btn ghost" onClick={onClose}>Annuler</button><button className="btn" disabled={!v || busy}>{busy ? 'Vérification…' : 'Relier'}</button></footer></form></Modal>
}
const localDay = (at: string) => { const d = new Date(at); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}` }
export function trend(s: Sales) { if (s.partial || s.prev30 <= 0) return null; const t = Math.round((s.d30 / s.prev30 - 1) * 100); return { t, text: `${t > 0 ? '+' : t < 0 ? '−' : ''}${Math.abs(t)} % par rapport aux 30 jours d’avant` } }
const ST: Record<string, [string, string]> = { succeeded: ['Payé', 'good'], failed: ['Échoué', 'bad'], pending: ['En attente', 'warn'] }
export function SalesPage({ p }: { p: Project }) {
  const { data, demo, toast, save, remove } = useApp(), g = useStripe(), [step, setStep] = useState<'' | 'unlock' | 'key' | 'off'>(''), [ask, setAsk] = useState(false), sy = salesOf(data.sync, p), s = sy?.sales, has = g.has(p), tr = s && trend(s), fresh = !!sy && localDay(sy.at) === today()
  useEffect(() => { if (has && !g.locked && (!sy || Date.now() - +new Date(sy.at) > STALE)) g.sync(p, true) }, [has, g.locked])
  useEffect(() => { if (step === 'unlock' && !g.locked) setStep('key') }, [g.locked, step])
  const link = () => demo ? toast('La liaison marche dans ta version installée') : setStep(g.locked ? 'unlock' : 'key')
  return <>{!has ? <section className="card repo0"><h2>Relie Stripe</h2><p className="quiet">Tes vraies ventes, les remboursements et les litiges à traiter, lus directement chez Stripe. La clé est en lecture seule et reste chiffrée dans ton coffre.</p><div className="btns"><button className="btn" onClick={link}>Relier Stripe</button></div></section> : <>
    <div className="tools"><p className="lead">{sy ? `Lu chez Stripe ${ago(sy.at)}` : 'Pas encore lu'}{s && !s.live && <span className="pill warn">Mode test</span>}</p><div className="btns"><button className="btn ghost" onClick={link}>Changer la clé</button><button className="btn" disabled={g.busy[p.id]} onClick={() => g.locked && !demo ? setAsk(true) : g.sync(p)}>{g.locked && !demo ? <Lock size={17} /> : <RefreshCw size={17} />}{g.busy[p.id] ? 'Lecture…' : g.locked && !demo ? 'Ouvrir le coffre' : 'Actualiser'}</button></div></div>
    {sy?.error && <p className="err" role="alert">{sy.error}</p>}{!s ? <Empty>Actualise pour lire tes ventes.</Empty> : <div className="grid12">
      <section className="card s12 figures"><div><span>Ventes, 30 jours</span><b>{cash(s.d30, s.currency)}</b><small>{tr ? tr.text : `${s.n30} paiement${s.n30 > 1 ? 's' : ''}`}</small></div><div><span>Aujourd’hui</span><b>{fresh ? cash(s.today, s.currency) : '—'}</b>{!fresh && <small>actualise pour voir</small>}</div><div><span>Panier moyen</span><b>{s.basket ? cash(s.basket, s.currency) : '—'}</b><small>{s.n30} paiement{s.n30 > 1 ? 's' : ''}</small></div><div><span>Solde disponible</span><b>{s.available === null ? '—' : cash(s.available, s.currency)}</b>{!!s.pending && <small>{cash(s.pending, s.currency)} en attente</small>}</div></section>
      <Card title="Ventes par jour" span={7}><DayBars days={s.days} from={s.from} currency={s.currency} /><p className="quiet end">Remboursements déduits, frais Stripe non déduits.{s.partial && ' Lecture limitée aux 2 000 derniers paiements : les totaux sont incomplets.'}{s.others && ` Seules les ventes en ${s.currency.toUpperCase()} sont comptées.`}</p></Card>
      <Card title="À traiter" span={5}>{s.disputes.length ? <ul className="mini">{s.disputes.map(d => <li key={d.id}><a className="grow" href={'https://dashboard.stripe.com/disputes/' + d.id} target="_blank" rel="noopener noreferrer">Litige : {REASON[d.reason] ?? 'motif à voir'}<small>{cash(d.amount, d.currency)}{d.due && `, réponse avant le ${day(d.due)}`}</small></a><span className="pill bad">À répondre</span></li>)}</ul> : <p className="quiet">Aucun litige à traiter.</p>}<dl className="plain"><div><dt>Remboursé, 30 jours</dt><dd>{cash(s.refunds30, s.currency)}</dd></div><div><dt>Paiements échoués, 30 jours</dt><dd>{s.failed30}</dd></div>{s.subs !== null && <div><dt>Abonnés actifs</dt><dd>{s.subs}{s.moreSubs && '+'}</dd></div>}</dl></Card>
      <Card title="Derniers paiements" span={12}>{s.recent.length ? <ul className="mini">{s.recent.map(c => <li key={c.id}><a className="grow" href={'https://dashboard.stripe.com/payments/' + c.id} target="_blank" rel="noopener noreferrer">{c.what || 'Paiement'}<small>{ago(c.at)}{c.refunded > 0 && `, ${cash(c.refunded, c.currency)} remboursés`}</small></a><span className={'pill ' + (ST[c.status]?.[1] ?? '')}>{ST[c.status]?.[0] ?? c.status}</span><b>{cash(c.amount, c.currency)}</b></li>)}</ul> : <p className="quiet">Aucun paiement sur la période.</p>}</Card></div>}
    <div className="card set booking"><label className="switch"><input type="checkbox" role="switch" checked={!!p.stripeBook} onChange={e => { const n = { ...p, stripeBook: e.target.checked || undefined }; save('projects', n, e.target.checked ? 'Ventes reportées dans Argent' : 'Report arrêté'); if (e.target.checked && s && !demo) book(n, s, save) }} />Reporter les ventes dans la page Argent</label><p>Une ligne par mois, mise à jour à chaque lecture. Ne saisis pas ces ventes à la main en plus.</p><button className="link red" onClick={() => demo ? link() : setStep('off')}>Déconnecter Stripe</button></div></>}
    {step === 'unlock' && g.locked && <UnlockModal onClose={() => setStep(x => x === 'unlock' ? '' : x)} />}{step === 'key' && <KeyForm p={p} onClose={() => setStep('')} />}{ask && <UnlockModal onClose={() => setAsk(false)} />}
    {step === 'off' && <Confirm title="Déconnecter Stripe ?" text="YAK oublie la clé et les chiffres lus. Supprime aussi la clé dans Stripe." action="Déconnecter" onYes={() => remove([['secrets', keyId(p)], ['sync', 'st-' + p.id]], 'Stripe déconnecté')} onClose={() => setStep('')} />}</>
}
