import { useState, type FormEvent } from 'react'
import { Check, Copy, Mail, Plus, Send } from 'lucide-react'
import { piecePdf } from '../joindre'
import { localToken } from '../lib/local'
import { newId, useApp } from '../ctx'
import { day, Empty, eur, Modal, Tag, when, type Filter, type Forms } from '../ui'
import { chaseText, dueOf, lateDays, openBills, signOf, sumOf } from '../lib/invoice'
import { fold } from '../lib/quick'
import { ago, parseAmount, today } from '../lib/logic'
import type { Money } from '../types'
import { useCopy } from '../bits'

/** Paiement reçu ou fait aujourd'hui, en entier. La date de la facture est gardée. */
export function usePaid() {
  const { patch } = useApp()
  return (m: Money) => patch('money', m.id, { open: undefined, issued: m.date, date: today() }, m.kind === 'income' ? 'Encaissé' : 'Payé')
}
/** Paiement à une autre date, ou seulement d'une partie : le reste demeure en attente */
function Paid({ m, onClose }: { m: Money; onClose(): void }) {
  const { patch, apply } = useApp(), [date, setDate] = useState(today()), [sum, setSum] = useState((m.amount / 100).toFixed(2).replace('.', ',')), [err, setErr] = useState(''), n = parseAmount(sum), rest = n === null ? 0 : m.amount - n
  const go = (e: FormEvent) => { e.preventDefault(); if (!n) return setErr('Écris le montant reçu, par exemple 1 250,00'); if (rest < 0) return setErr('C’est plus que le montant de la facture'); if (!date || date < '1990' || date > today()) return setErr('Choisis une date passée ou aujourd’hui'); if (rest > 0) apply([{ c: 'money', id: m.id, part: { amount: rest } }, { c: 'money', item: { ...m, id: newId(), open: undefined, issued: m.date, date, amount: n, label: `${m.label} (partie)`, createdAt: new Date().toISOString() } }], `${eur(n)} notés, il reste ${eur(rest)}`); else patch('money', m.id, { open: undefined, issued: m.date, date }, m.kind === 'income' ? 'Encaissé' : 'Payé'); onClose() }
  return <Modal icon={Check} title={m.kind === 'income' ? 'Paiement reçu' : 'Paiement fait'} sub={m.label} onClose={onClose}><form onSubmit={go} noValidate><div className="cols"><div className="field"><label htmlFor="pda">Date</label><input id="pda" type="date" max={today()} value={date} onChange={e => setDate(e.target.value)} /></div><div className="field"><label htmlFor="pdm">Montant en euros</label><input id="pdm" inputMode="decimal" value={sum} onChange={e => setSum(e.target.value)} />{rest > 0 && !!n && <small>Il restera {eur(rest)} en attente.</small>}</div></div>{err && <small className="err" role="alert">{err}</small>}<footer><button type="button" className="btn ghost" onClick={onClose}>Annuler</button><button className="btn">Enregistrer</button></footer></form></Modal>
}
/** Factures en attente, celles des clients puis celles à payer */
export function Bills({ forms, projectId, filter }: { forms: Forms; projectId?: string; filter?: Filter }) {
  const { data } = useApp(), now = today(), paid = usePaid(), [chase, setChase] = useState<Money | null>(null), [part, setPart] = useState<Money | null>(null)
  const block = (kind: Money['kind'], title: string, none: string, act: string) => {
    const l = openBills(data, kind, projectId).filter(m => !filter || filter.test(m.projectId, m.label, m.who, m.ref)), late = l.filter(m => lateDays(m, now) > 0)
    return <section className="bills"><header className="tools"><h2>{title}</h2><p className="quiet">{l.length > 0 && <>{eur(sumOf(l))}{late.length > 0 && <span className="err">, dont {eur(sumOf(late))} en retard</span>}</>}</p><button className="btn ghost sm" onClick={() => forms.add('money', { kind, open: true, projectId })}><Plus size={16} />Ajouter</button></header>
      {l.length ? <ul className="rows">{l.map(m => { const n = lateDays(m, now); return <li key={m.id}><span className="main"><button className="link2" onClick={() => forms.edit('money', m)}>{m.label}</button><small>{[m.who, m.ref, `du ${day(m.date)}`, m.chased && `relancé ${m.chased === now ? 'aujourd’hui' : ago(m.chased + 'T12:00')}`].filter(Boolean).join(', ')}</small></span>{!projectId && <Tag id={m.projectId} />}<time className={n ? 'err' : ''}>{when(dueOf(m))}</time><b className="amt">{eur(m.amount)}</b>
        <span className="btns">{kind === 'income' && <button className="btn ghost sm" onClick={() => setChase(m)}><Send size={15} />Relancer</button>}<button className="btn ghost sm" onClick={() => paid(m)}><Check size={16} />{act}</button><button className="link" onClick={() => setPart(m)}>Autre date ou montant</button></span></li> })}</ul> : <Empty>{filter?.on ? 'Aucune facture ne correspond au filtre.' : none}</Empty>}</section>
  }
  return <>{block('income', 'À encaisser', 'Aucune facture client en attente.', 'Encaissé')}{block('expense', 'À payer', 'Aucune facture à payer.', 'Payé')}{chase && <Chase m={chase} onClose={() => setChase(null)} />}{part && <Paid m={part} onClose={() => setPart(null)} />}</>
}
export function Chase({ m, onClose }: { m: Money; onClose(): void }) {
  const { data, patch, setDraft, go } = useApp(), copy = useCopy(), first = chaseText(m, signOf(data, m), today())
  const [body, setBody] = useState(first.body), [subject, setSubject] = useState(first.subject), to = data.contacts.find(c => c.email && m.who && fold(c.name) === fold(m.who))?.email ?? ''
  const piece = m.id.startsWith('pc-') ? data.items.find(i => i.id === m.id.slice(3)) : undefined, [busy, setBusy] = useState(false), co = data.companies.find(c => c.id === data.projects.find(p => p.id === m.projectId)?.companyId) ?? (data.companies.length === 1 ? data.companies[0] : undefined)
  const joined = async () => { if (!piece || !localToken()) return []; setBusy(true); try { return [await piecePdf(piece, co)] } catch { return [] } finally { setBusy(false) } }
  const done = () => { patch('money', m.id, { chased: today() }, 'Relance notée'); onClose() }
  return <Modal guard icon={Send} title="Relancer le client" sub={`${m.label}, ${eur(m.amount)}`} wide onClose={onClose}><div className="body"><p className="quiet mto">{to ? `Pour ${to}.` : 'Aucune adresse e-mail : ajoute un contact au même nom que le client.'}</p><div className="field"><label htmlFor="chs">Objet</label><input id="chs" value={subject} onChange={e => setSubject(e.target.value)} /></div><textarea aria-label="Message de relance" rows={12} value={body} onChange={e => setBody(e.target.value)} /></div>
    <footer><button className="btn ghost" onClick={() => copy(body, 'Message')}><Copy size={16} />Copier</button><a className="btn ghost" href={`mailto:${encodeURIComponent(to).replace('%40', '@')}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`}><Mail size={16} aria-hidden />Ma messagerie</a><button className="btn ghost" disabled={busy} onClick={async () => { setDraft({ files: await joined(), bill: m.id, to, subject, text: body, projectId: m.projectId }); go('mail'); onClose() }}><Send size={16} />{busy ? 'Facture en PDF…' : piece ? 'Envoyer avec la facture' : 'Écrire dans YAK'}</button><button className="btn" onClick={done}>C’est envoyé</button></footer></Modal>
}
