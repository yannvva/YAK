import { useEffect, useRef, useState } from 'react'
import { Lock, Plus, RefreshCw, ShoppingBag } from 'lucide-react'
import { useApp } from '../ctx'
import { bookProducts, keyId, salesOf, useStripe } from '../bits'
import { AppIcon } from '../parts'
import { Modal } from '../ui'
import { StripeKeyForm } from './Sales'
import { UnlockModal } from './Unlock'
import { unseal } from '../lib/vault'
import { cash } from '../lib/stripe'
import { PAY_ID } from '../lib/ventes'
import { ago, today } from '../lib/logic'
import type { Project } from '../types'

const FRESH = 10 * 60_000
/** Argent branché sur Stripe : les ventes réelles se lisent à l'ouverture et s'écrivent avec leur vrai intitulé */
export function StripeBand({ projectId }: { projectId?: string }) {
  const { data, demo, vault, store, save, toast, go, access } = useApp(), g = useStripe(), t = today(), mine = data.projects.filter(p => access(p.id).mine && (!projectId || p.id === projectId)), on = mine.filter(g.has), [add, setAdd] = useState(false), [ask, setAsk] = useState(false), [busy, setBusy] = useState(''), [want, setWant] = useState(''), did = useRef(new Set<string>())
  const booked = (p: Project) => data.money.some(m => m.projectId === p.id && m.id.startsWith(PAY_ID))
  /** Toute l'année, une ligne par produit et par mois, frais compris */
  async function fill(p: Project) {
    const k = data.secrets.find(x => x.id === keyId(p)); if (!k || !vault) return setAsk(true); setBusy(p.id)
    try { const n = { ...p, stripeBook: true, stripeBy: 'produit' as const }; save('projects', n); const r = await bookProducts(n, (await unseal(vault, k)).password, data.money, store, t.slice(0, 4) + '-01'); toast(r.live ? `${p.name} : ventes de l’année écrites dans Argent` : 'Clé de test : rien n’est écrit dans Argent', !r.live); await g.sync(n, true) } catch (e) { toast((e as Error).message, true) } finally { setBusy('') }
  }
  // Une lecture à l'ouverture de la page, puis au clic : jamais en boucle
  useEffect(() => { if (demo || !vault) return; for (const p of on) { const at = salesOf(data.sync, p)?.at; if (did.current.has(p.id) || at && Date.now() - +new Date(at) < FRESH) continue; did.current.add(p.id); g.sync(p, true) } }, [!!vault, on.map(p => p.id).join()])
  // La clé vient d'être rangée : dès qu'elle est lisible, l'année s'écrit
  useEffect(() => { const p = on.find(p => p.id === want); if (p && vault && data.secrets.some(x => x.id === keyId(p))) { setWant(''); if (!booked(p)) void fill(p) } }, [want, !!vault, data.secrets])
  const all = () => vault || demo ? on.forEach(p => g.sync(p)) : setAsk(true), reading = !!busy || on.some(p => g.busy[p.id])
  if (!on.length) return mine.length ? <section className="card sband empty0"><span className="sicon"><ShoppingBag size={19} aria-hidden /></span><div className="grow"><b>Relie Stripe pour voir tes vrais montants</b><p>Ventes, frais et remboursements s’écrivent tout seuls ici, avec le nom de chaque produit.</p></div><button className="btn" onClick={() => setAdd(true)}>Relier Stripe</button>{add && <Link p={mine.find(p => p.id === projectId)} onDone={p => { setAdd(false); setWant(p.id) }} onClose={() => setAdd(false)} />}</section> : null
  return <section className="card sband"><header><h2>Stripe en direct</h2><span className="btns">{!projectId && <button className="btn ghost sm" onClick={() => setAdd(true)}><Plus size={15} aria-hidden />Relier un compte</button>}<button className="btn ghost sm" disabled={reading} onClick={all}>{vault || demo ? <RefreshCw size={15} aria-hidden /> : <Lock size={15} aria-hidden />}{reading ? 'Lecture…' : vault || demo ? 'Actualiser' : 'Ouvrir le coffre'}</button></span></header>
    <ul>{on.map(p => { const y = salesOf(data.sync, p), s = y?.sales, m = s?.months[t.slice(0, 7)]; return <li key={p.id}><button className="who" onClick={() => go(`projet/${p.id}/ventes`)}><AppIcon p={p} size={32} /><span><b>{p.name}</b><small>{y?.error ? <span className="err">{y.error}</span> : y ? `Lu ${ago(y.at)}${s && !s.live ? ', mode test' : ''}` : 'Pas encore lu'}</small></span></button>
      <dl><div><dt>Ce mois-ci</dt><dd>{s ? cash(m ?? 0, s.currency) : '—'}</dd></div><div><dt>30 jours</dt><dd>{s ? cash(s.d30, s.currency) : '—'}</dd></div><div><dt>Disponible</dt><dd>{s?.available == null ? '—' : cash(s.available, s.currency)}</dd></div><div><dt>Remboursé</dt><dd>{s ? cash(s.refunds30, s.currency) : '—'}</dd></div></dl>
      {p.stripeBook ? <span className="pill good">Écrit dans Argent</span> : demo ? null : booked(p) ? <span className="pill" title="Tu as déjà ajouté des ventes une par une : les écrire aussi automatiquement les compterait deux fois.">Ajout manuel</span> : <button className="btn sm" disabled={reading} onClick={() => fill(p)}>Écrire l’année dans Argent</button>}</li> })}</ul>
    {add && <Link onDone={p => { setAdd(false); setWant(p.id) }} onClose={() => setAdd(false)} />}{ask && <UnlockModal onClose={() => setAsk(false)} />}</section>
}
const Link = ({ p, onDone, onClose }: { p?: Project; onDone(p: Project): void; onClose(): void }) => <Modal guard icon={ShoppingBag} title="Relier Stripe" sub="Tes vraies ventes, en lecture seule" onClose={onClose}><StripeKeyForm project={p} onDone={onDone} onCancel={onClose} /></Modal>
