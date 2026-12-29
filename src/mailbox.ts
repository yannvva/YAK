import { useSyncExternalStore } from 'react'
import { useApp } from './ctx'
import { unseal } from './lib/vault'
import { local, localToken } from './lib/local'
import type { Exchange, MailAnswer, MailBody, MailCall, MailLine, Secret } from './types'

export type Row = MailLine & { box: string; folder: string }
export const keyOf = (r: Pick<Row, 'box' | 'folder' | 'uid'>) => `${r.box}:${r.folder}:${r.uid}`
/** Transport : le lanceur de cet ordinateur */
export function useMailbox() {
  const { vault, data } = useApp()
  const way = !!localToken()
  return { way, async call(box: Secret, q: Pick<MailCall, 'op'> & Partial<MailCall>): Promise<MailAnswer> {
    if (!vault) throw new Error('Ouvre d’abord le coffre')
    const c = await unseal(vault, data.secrets.find(s => s.id === box.id) ?? box), d: MailCall = { host: c.host ?? '', port: +(c.port || 993), user: c.login || box.handle || '', pass: c.password ?? '', ...(c.smtp && { smtp: c.smtp, smtpPort: +(c.smtpPort || 465) }), ...q }
    if (!way) throw new Error('Pour lire tes mails, ouvre YAK avec « lancer-yak.cmd » sur ton ordinateur.')
    return local<MailAnswer>('mail', d)
  } }
}
/** Réponses commencées : la page Mail et la conversation écrivent dans le même texte */
export const DRAFTS = new Map<string, string>(), HIST = new Map<string, Exchange[]>(), BODIES = new Map<string, MailBody>(), SENT = new Set<string>(), REFS = new Map<string, Row>()
export type OpenMail = { r: Row; b: MailBody; box?: Secret; pid?: string; sample: boolean }
let open: OpenMail | null = null, tick = 0
const subs = new Set<() => void>(), ping = () => { tick++; subs.forEach(f => f()) }
const watch = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
export const setOpenMail = (x: OpenMail | null) => { if (x?.b === open?.b && x?.pid === open?.pid) return; open = x; ping() }
export const openMail = () => open
export const useOpenMail = () => useSyncExternalStore(watch, () => open)
/** Se redessine quand un brouillon change ou qu'une réponse part */
export const useDrafts = () => useSyncExternalStore(watch, () => tick)
export const setDraftOf = (k: string, t: string) => { if ((DRAFTS.get(k) ?? '') === t) return; if (t.trim()) DRAFTS.set(k, t); else DRAFTS.delete(k); ping() }
export const markSent = (k: string) => { SENT.add(k); DRAFTS.delete(k); ping() }
export const forgetMail = () => { open = null; [DRAFTS, HIST, BODIES, REFS].forEach(x => x.clear()); ping() }
/** Référence courte donnée à l'IA à la place d'une adresse : m1, m2… */
export const refOf = (r: Row) => { for (const [k, x] of REFS) if (keyOf(x) === keyOf(r)) return k; const k = 'm' + (REFS.size + 1); REFS.set(k, r); return k }
export const replySubject = (s: string) => /^re ?:/i.test(s) ? s : `Re: ${s}`
export const quoteOf = (r: Row, b: MailBody) => `\n\nLe ${new Date(r.at).toLocaleDateString('fr-FR')}, ${r.from} a écrit :\n${b.text.split('\n').slice(0, 60).map(l => '> ' + l).join('\n')}`
export async function bodyOf(m: ReturnType<typeof useMailbox>, r: Row, box: Secret): Promise<MailBody> { const k = keyOf(r), old = BODIES.get(k); if (old) return old; const b = (await m.call(box, { op: 'body', folder: r.folder, uid: r.uid })).body; if (!b) throw new Error('Message introuvable'); BODIES.set(k, b); return b }
/** Envoie une réponse avec signature et message d'origine. Appelé seulement par ton clic sur Envoyer. */
export const sendReply = (m: ReturnType<typeof useMailbox>, box: Secret, r: Row, b: MailBody, text: string) => m.call(box, { op: 'send', folder: r.folder, uid: r.uid, mail: { from: box.handle ?? '', to: b.reply ?? r.mail ?? '', subject: replySubject(r.subject), text: text.trimEnd() + (box.sign && !text.includes(box.sign) ? `\n\n${box.sign}` : '') + quoteOf(r, b), reply: b.id, refs: b.refs } })
const AI = new Map<string, string>()
/** Écrit une réponse d'agent dans la page Mail. Un texte tapé à la main n'est jamais écrasé sans demande. */
export function writeInPage(k: string, t: string, force = false) { const cur = DRAFTS.get(k); if (cur && cur !== t && cur !== AI.get(k) && !force) return false; AI.set(k, t); setDraftOf(k, t); return true }
/** Cherche dans toutes les boîtes en même temps, du plus récent au plus ancien ; sans mots, les derniers reçus */
export async function searchBoxes(m: ReturnType<typeof useMailbox>, boxes: Secret[], query?: string): Promise<Row[]> {
  const res = await Promise.allSettled(boxes.map(async b => ((await m.call(b, { op: 'list', folder: 'INBOX', query: query || undefined })).list ?? []).map((x): Row => ({ ...x, box: b.id, folder: 'INBOX' }))))
  if (res.length && res.every(r => r.status === 'rejected')) throw (res[0] as PromiseRejectedResult).reason
  return res.flatMap(r => r.status === 'fulfilled' ? r.value : []).map(r => SENT.has(keyOf(r)) ? { ...r, answered: true } : r).sort((a, b) => b.at.localeCompare(a.at))
}
