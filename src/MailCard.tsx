import { useState } from 'react'
import { ArrowUpRight, Check, Copy, Mail, Send } from 'lucide-react'
import { newId, useApp } from './ctx'
import { useCopy } from './bits'
import { Select, Suggest } from './select'
import { when } from './ui'
import { UnlockModal } from './pages/Unlock'
import { addDays, today } from './lib/logic'
import { fold } from './lib/quick'
import { BODIES, bodyOf, DRAFTS, HIST, keyOf, markSent, openMail, replySubject, sendReply, SENT, setDraftOf, useDrafts, useMailbox, type Row } from './mailbox'
import { FLYING, useCare, useGrace } from './courrier'
import type { Act } from './types'

const WAIT: [string, number][] = [['Pas de relance', 0], ['Relance dans 3 jours', 3], ['Relance dans 1 semaine', 7]]
/** Le message écrit par un agent : modifiable et envoyé d'ici, d'un clic, sans changer de page */
export function MailCard({ a, last, onDone }: { a: Act; /** version la plus récente pour ce message */ last: boolean; onDone(text: string): void }) {
  const { data, demo, vault, go, save, toast, setDraft } = useApp(), m = useMailbox(), copy = useCopy(), boxes = data.secrets.filter(s => s.type === 'mail'), at = a.mail, k = at ? keyOf(at) : '', person = !a.to ? undefined : data.contacts.find(c => c.email && (fold(c.name) === fold(a.to!) || fold(c.name).includes(fold(a.to!)))), pid = data.projects.find(p => p.name === a.project)?.id
  useDrafts()
  const [own, setOwn] = useState(a.detail), [to, setTo] = useState(person ? person.email! : /@/.test(a.to ?? '') ? a.to! : ''), [sub, setSub] = useState(a.title), [from, setFrom] = useState(at?.box ?? (boxes.find(b => b.projectId && b.projectId === pid) ?? boxes[0])?.id ?? ''), [wait, setWait] = useState(0), [busy, setBusy] = useState(false), [err, setErr] = useState(''), [ask, setAsk] = useState(false), gone = a.done || last && !!k && SENT.has(k), text = k && last ? DRAFTS.get(k) ?? own : own, set = (x: string) => { setOwn(x); if (k && last) setDraftOf(k, x) }
  const care = useCare(text, `${data.contacts.map(c => `${c.email ?? ''} ${c.phone ?? ''}`).join('\n')}\n${at ? BODIES.get(k)?.text ?? '' : ''}\n${at ? (HIST.get((at.mail ?? '').toLowerCase()) ?? []).map(x => x.text).join('\n') : ''}\n${data.deadlines.map(d => d.date.split('-').reverse().slice(0, 2).join('/')).join(' ')}`), grace = useGrace()
  async function send() {
    setErr(''); if (!text.trim()) return setErr('Le message est vide'); if (care.stop.length) return setErr(care.stop[0])
    const o = openMail(); if (demo || o?.sample) { if (k) markSent(k); onDone(text); return toast('Démonstration : rien n’est parti') }
    if (!vault) return setAsk(true); const box = data.secrets.find(s => s.id === (at?.box ?? from)); if (!box) return setErr('Relie d’abord une boîte mail dans Connexions'); if (!at && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to.trim())) return setErr('Écris l’adresse du destinataire')
    if (k && FLYING.has(k)) return setErr('Cet envoi est déjà en cours'); setBusy(true); if (k) FLYING.add(k); if (!await grace(at?.from ?? to.trim())) { FLYING.delete(k); return setBusy(false) }
    try {
      const r = at ? await sendReply(m, box, at as Row, await bodyOf(m, at as Row, box), text) : await m.call(box, { op: 'send', mail: { from: box.handle ?? '', to: to.trim(), subject: sub.trim(), text: text.trimEnd() + (box.sign && !text.includes(box.sign) ? `\n\n${box.sign}` : '') } })
      if (k) markSent(k); onDone(text); const mail = at?.mail ?? to.trim(), old = data.follows.find(f => f.kind === 'suivi' && f.state !== 'fait' && f.mail === mail && (!at || f.uid === at.uid))
      if (wait || old) save('follows', { ...old, id: old?.id ?? newId(), kind: 'suivi', mail, from: at?.from ?? person?.name ?? mail, subject: at?.subject ?? sub, projectId: box.projectId, box: box.id, ...(at && { uid: at.uid, folder: at.folder }), state: wait ? 'attente' : 'fait', due: wait ? addDays(today(), wait) : old?.due, createdAt: new Date().toISOString() })
      toast(r.note ?? (wait ? `Envoyé. Relance prévue ${when(addDays(today(), wait))}` : 'Message envoyé'))
    } catch (x) { setErr((x as Error).message) } finally { FLYING.delete(k); setBusy(false) }
  }
  const see = () => { go('mail'); if (at) setTimeout(() => dispatchEvent(new CustomEvent('yak-mail', { detail: at })), 700); else { setDraft({ from, to, subject: sub, text, projectId: pid }) } }, here = !!at && !!openMail() && keyOf(openMail()!.r) === k
  return <article className={gone ? 'mailcard sent' : 'mailcard'}><header><Mail size={17} aria-hidden /><div className="grow"><b>{at ? `Réponse à ${at.from}` : sub || 'Nouveau message'}</b><small>{at ? replySubject(at.subject) : 'Message neuf'}</small></div>{gone ? <span className="pill good"><Check size={14} aria-hidden />Envoyé</span> : here && last && <span className="pill">Écrite dans la page</span>}</header>
    {gone || !last ? <details><summary>{gone ? 'Relire le message' : 'Version précédente'}</summary><p className="pre">{a.detail}</p>{!gone && <button type="button" className="link" onClick={() => setDraftOf(k, a.detail)}>Reprendre cette version</button>}</details> : <>
      {!at && <div className="mcto"><label><span>À</span><Suggest inputMode="email" options={data.contacts.filter(c => c.email).map(c => ({ v: c.email!, label: c.name, sub: c.email }))} value={to} onChange={e => setTo(e.target.value)} /></label><label><span>Objet</span><input value={sub} onChange={e => setSub(e.target.value)} /></label>{boxes.length > 1 && <label><span>De</span><Select value={from} onChange={e => setFrom(e.target.value)}>{boxes.map(b => <option key={b.id} value={b.id}>{b.handle ?? b.label}</option>)}</Select></label>}</div>}
      <textarea aria-label="Texte du message" rows={Math.min(14, Math.max(5, Math.ceil(text.length / 62) + text.split('\n').length - 1))} value={text} onChange={e => set(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); void send() } }} />
      {care.look.length > 0 && <ul className="care" aria-label="À vérifier avant d’envoyer">{care.look.map(x => <li key={x}>{x}</li>)}</ul>}{err && <p className="err" role="alert">{err}</p>}
      <footer><button type="button" className="btn" disabled={busy} onClick={send}><Send size={16} aria-hidden />{busy ? 'Envoi…' : 'Envoyer'}</button><Select className="slim" aria-label="Relance" value={wait} onChange={e => setWait(+e.target.value)}>{WAIT.map(([l, n]) => <option key={n} value={n}>{l}</option>)}</Select><span className="grow" /><button type="button" className="icon" aria-label="Copier" title="Copier" onClick={() => copy(text, 'Message')}><Copy size={16} /></button>{!here && <button type="button" className="icon" aria-label="Voir dans Mail" title="Voir dans Mail" onClick={see}><ArrowUpRight size={17} /></button>}</footer></>}
    {ask && <UnlockModal onClose={() => setAsk(false)} />}</article>
}
