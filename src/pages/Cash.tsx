import { useState, type FormEvent } from 'react'
import { Pencil, TriangleAlert } from 'lucide-react'
import { useApp } from '../ctx'
import { day, eur, IconBtn, Modal } from '../ui'
import { today } from '../lib/logic'
import { cents } from '../lib/bank'
import { SOLDE, treso } from '../lib/treso'

/** Combien il reste, et jusqu'à quand : à partir du solde de la banque */
export function CashCard() {
  const { own } = useApp(), now = today(), t = treso(own, now), [edit, setEdit] = useState(false)
  if (!t) return own.money.length ? <section className="card cash0"><p><b>Combien il te reste, et jusqu’à quand ?</b><small>Donne le solde de ton compte : YAK y ajoute ce qui est prévu sur 90 jours.</small></p><button className="btn ghost sm" onClick={() => setEdit(true)}>Écrire mon solde</button>{edit && <Solde onClose={() => setEdit(false)} />}</section> : null
  const all = t.curve.flatMap(c => [c[1], c[2]]), hi = Math.max(0, ...all), lo = Math.min(0, ...all), W = 600, H = 96, x = (i: number) => i / 90 * W, y = (v: number) => H - 4 - (v - lo) / (hi - lo || 1) * (H - 8), path = (k: 1 | 2) => t.curve.map((c, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(c[k]).toFixed(1)}`).join('')
  return <section className="card cash gapb" aria-label="Trésorerie"><header><div className="mhead"><h2>Trésorerie</h2><p>Solde lu le {day(t.read.date)}{t.age > 14 && <span className="warnline">, il y a {t.age} jours : pense à le mettre à jour</span>}</p></div><IconBtn icon={Pencil} label="Changer le solde" onClick={() => setEdit(true)} /></header>
    <div className="figures"><div><span>Aujourd’hui, estimé</span><b className={t.today < 0 ? 'err' : ''}>{eur(t.today)}</b></div><div><span>Dans 30 jours, sans tes clients</span><b className={t.d30[0] < 0 ? 'err' : ''}>{eur(t.d30[0])}</b></div><div><span>Dans 30 jours, s’ils paient</span><b className={t.d30[1] < 0 ? 'err' : ''}>{eur(t.d30[1])}</b><small>{eur(t.owed)} attendus en tout</small></div><div><span>Point le plus bas</span><b className={t.low.amount < 0 ? 'err' : ''}>{eur(t.low.amount)}</b><small>{t.low.date === now ? 'aujourd’hui' : `le ${day(t.low.date)}`}</small></div></div>
    <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={`Solde prévu sur 90 jours : ${eur(t.d90[0])} sans les paiements des clients, ${eur(t.d90[1])} avec.`}>{lo < 0 && <line x1="0" x2={W} y1={y(0)} y2={y(0)} className="zero" />}<path d={path(2)} className="hope" /><path d={path(1)} className="sure" /></svg>
    <p className="cashl"><span><i className="k1" aria-hidden />Sans les paiements des clients : {eur(t.d90[0])} dans 90 jours</span><span><i className="k2" aria-hidden />Avec : {eur(t.d90[1])}</span></p>
    {t.dry && <p className="err cashw"><TriangleAlert size={16} aria-hidden />Sans paiement de tes clients, le compte passe sous zéro {t.dry === now ? 'dès aujourd’hui' : `le ${day(t.dry)}`}.</p>}{edit && <Solde onClose={() => setEdit(false)} />}</section>
}
function Solde({ onClose }: { onClose(): void }) {
  const { own, save } = useApp(), old = own.sync.find(s => s.id === SOLDE)?.bank, [v, setV] = useState(old ? (old.amount / 100).toFixed(2).replace('.', ',') : ''), [d, setD] = useState(today()), [err, setErr] = useState('')
  const go = (e: FormEvent) => { e.preventDefault(); const n = cents(v); if (n === undefined) return setErr('Écris le solde, par exemple 1 250,00'); if (!d || d > today()) return setErr('Choisis une date passée ou aujourd’hui'); save('sync', { id: SOLDE, projectId: '', at: new Date().toISOString(), bank: { amount: n, date: d } }, 'Solde enregistré'); onClose() }
  return <Modal title="Solde de ton compte" sub="Celui affiché par ta banque. Additionne si tu as plusieurs comptes." onClose={onClose}><form onSubmit={go} noValidate><div className="cols"><div className="field"><label htmlFor="sdm">Solde en euros</label><input id="sdm" inputMode="decimal" autoFocus value={v} onChange={e => setV(e.target.value)} /></div><div className="field"><label htmlFor="sdd">À la date du</label><input id="sdd" type="date" max={today()} value={d} onChange={e => setD(e.target.value)} /></div></div><p className="quiet">Un relevé au format OFX met ce solde à jour tout seul.</p>{err && <small className="err" role="alert">{err}</small>}<footer><button type="button" className="btn ghost" onClick={onClose}>Annuler</button><button className="btn">Enregistrer</button></footer></form></Modal>
}
