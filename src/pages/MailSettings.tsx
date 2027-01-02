import { useState } from 'react'
import { AtSign, Check, CircleAlert, MailCheck, Pencil, Plus, Trash2, Wifi } from 'lucide-react'
import { useApp } from '../ctx'
import { Empty, IconBtn, Modal, ProjectSelect, Segment } from '../ui'
import { useMailbox } from '../mailbox'
import { DBOX } from './Mail'
import { UnlockModal } from './Unlock'
import { MailConnect } from './Connections'
import { localToken } from '../lib/local'
import { RANKS, type Rank } from '../lib/triage'
import { ago } from '../lib/logic'
import type { Secret } from '../types'

type Seen = { ok: boolean; text: string }
/** Réglages > Mail : passerelle, boîtes, signatures et règles de tri */
export function MailSettings() {
  const { data, own, vault, go, toast, demo, setSecret, patch, remove, project } = useApp(), m = useMailbox(), real = data.secrets.filter(s => s.type === 'mail'), sample = demo && !real.length, boxes = sample ? DBOX as unknown as Secret[] : real, rules = own.follows.filter(f => f.kind === 'regle')
  const [add, setAdd] = useState(false), [unlock, setUnlock] = useState(false), [sign, setSign] = useState<Secret | null>(null), [seen, setSeen] = useState<Record<string, Seen>>({}), [busy, setBusy] = useState(''), ready = sample || !!m.way, linked = !!localToken()
  async function test(l: Secret[]) {
    if (demo) return toast('Le test marche dans ta version installée'); if (!vault) return setUnlock(true)
    for (const b of l) { setBusy(b.id); const t = Date.now(); try { const r = await m.call(b, { op: 'test' }); setSeen(s => ({ ...s, [b.id]: { ok: true, text: `Répond en ${((Date.now() - t) / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s. ${r.note ?? 'Lecture et envoi prêts.'}` } })) } catch (e) { setSeen(s => ({ ...s, [b.id]: { ok: false, text: (e as Error).message } })) } } setBusy('')
  }
  const steps: [string, boolean, string][] = [['Passerelle', ready, linked ? 'Lanceur relié' : sample ? 'Exemple' : 'À relier'], ['Boîtes', boxes.length > 0, boxes.length ? `${boxes.length} reliée${boxes.length > 1 ? 's' : ''}` : 'Aucune'], ['Tri', true, rules.length ? `${rules.length} règle${rules.length > 1 ? 's' : ''} à toi` : 'Automatique']]
  return <><section className="card steps3">{steps.map(([l, ok, s], i) => <div key={l} className={ok ? 'ok' : ''}><span aria-hidden>{ok ? <Check size={16} /> : i + 1}</span><p><b>{l}</b><small>{s}</small></p></div>)}<button className="btn" disabled={!ready || !boxes.length} onClick={() => go('mail')}>Ouvrir mes mails</button></section>
    <section className="card set wide2"><h2>Passerelle</h2><p>Un navigateur ne parle pas aux serveurs mail. La passerelle le fait pour lui, sans garder ton mot de passe.</p>
      <div className="conn"><div><b>Lanceur de cet ordinateur</b><small>{linked ? 'Relié, utilisé en premier. Tes mails vont droit de ton hébergeur à cet ordinateur.' : 'Gratuit. Marche sur l’ordinateur où il tourne.'}</small></div>{linked ? <span className="pill good">Prêt</span> : <button className="btn ghost" onClick={() => go('connexions')}>Relier</button>}</div></section>
    <section className="card set wide2"><header><h2>Boîtes mail</h2><span className="btns">{boxes.length > 0 && <button className="btn ghost sm" disabled={!!busy} onClick={() => test(boxes)}><Wifi size={15} />{busy ? 'Test…' : 'Tout tester'}</button>}<button className="btn sm" onClick={() => demo ? toast('Relie tes vraies boîtes dans ta version installée') : setAdd(true)}><Plus size={15} />Relier une boîte</button></span></header>
      {boxes.length ? <ul className="mini boxes">{boxes.map(b => { const s = data.sync.find(x => x.id === 'ml-' + b.id), r = seen[b.id]; return <li key={b.id}><AtSign size={18} aria-hidden /><span className="grow">{b.handle ?? b.label}<small>{project(b.projectId)?.name ?? 'Sans projet'}{s?.mail && `, ${s.mail.unread} non lu${s.mail.unread > 1 ? 's' : ''}, relevée ${ago(s.at)}`}{b.sign ? ', avec signature' : ', sans signature'}</small>{r && <small className={r.ok ? 'ok0' : 'err'} role="status">{r.ok ? <MailCheck size={14} aria-hidden /> : <CircleAlert size={14} aria-hidden />} {r.text}</small>}{busy === b.id && <small>Connexion au serveur…</small>}</span>{!sample && <ProjectSelect value={b.projectId ?? ''} onChange={v => { patch('secrets', b.id, { projectId: v || undefined }, v ? `Boîte rangée dans ${project(v)?.name}` : 'Boîte sans projet'); if (data.sync.some(x => x.id === 'ml-' + b.id)) patch('sync', 'ml-' + b.id, { projectId: v }) }} none="Sans projet" />}<button className="btn ghost sm" onClick={() => setSign(b)}>Signature</button>{!sample && <><button className="btn ghost sm" disabled={!!busy} onClick={() => test([b])}>Tester</button><IconBtn icon={Pencil} label={'Modifier ' + (b.handle ?? b.label)} onClick={() => setSecret(b.id)} /></>}</li> })}</ul> : <Empty>Relie ta première boîte avec son adresse et son mot de passe. Gmail, Outlook et Microsoft 365 s’ouvrent avec ton compte. Yahoo et iCloud demandent un mot de passe d’application.</Empty>}</section>
    <section className="card set wide2"><h2>Tri du courrier</h2><p>YAK classe chaque mail d’après tes contacts, tes factures et les mots du message. Une règle passe avant tout le reste. Tu en crées une depuis un mail ouvert.</p>
      {rules.length ? <ul className="mini">{rules.map(r => <li key={r.id}><span className="grow">{r.from || r.mail}<small>{r.mail}</small></span><Segment label={'Classement de ' + r.mail} value={r.rank ?? 'read'} onChange={v => patch('follows', r.id, { rank: v as Rank }, 'Règle modifiée')} options={RANKS} /><IconBtn icon={Trash2} danger label={'Retirer la règle de ' + r.mail} onClick={() => remove([['follows', r.id]], 'Règle retirée')} /></li>)}</ul> : <p className="quiet">Aucune règle à toi pour l’instant.</p>}</section>
    {add && (vault ? <MailConnect onClose={() => setAdd(false)} /> : <UnlockModal onClose={() => { if (!data.meta.length) setAdd(false) }} />)}{unlock && <UnlockModal onClose={() => setUnlock(false)} />}{sign && <SignForm b={sign} sample={sample} onClose={() => setSign(null)} />}</>
}
function SignForm({ b, sample, onClose }: { b: Secret; sample: boolean; onClose(): void }) {
  const { patch, toast, data, project } = useApp(), co = data.companies.find(c => c.id === project(b.projectId)?.companyId), [t, setT] = useState(b.sign ?? [co?.manager, co?.name ?? project(b.projectId)?.name, b.handle].filter(Boolean).join('\n'))
  return <Modal guard icon={Pencil} title="Signature" sub={b.handle ?? b.label} onClose={onClose}><form onSubmit={e => { e.preventDefault(); if (sample) toast('La signature s’enregistre dans ta version installée'); else patch('secrets', b.id, { sign: t.trim() || undefined }, 'Signature enregistrée'); onClose() }}><div className="field"><label htmlFor="sgt">Ajoutée à la fin de chaque message envoyé depuis cette boîte</label><textarea id="sgt" rows={5} value={t} onChange={e => setT(e.target.value)} /></div><footer><button type="button" className="btn ghost" onClick={onClose}>Annuler</button><button className="btn">Enregistrer</button></footer></form></Modal>
}
