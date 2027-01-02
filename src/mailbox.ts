import { LANCER } from './lib/poste.ts'
import { useSyncExternalStore } from 'react'
import { useApp } from './ctx'
import { seal, unseal } from './lib/vault'
import type { Conn } from './lib/mcp'
import { local, localToken } from './lib/local'
import type { Exchange, MailAnswer, MailBody, MailCall, MailFile, MailLine, Secret, Wait } from './types'

export type Row = MailLine & { box: string; folder: string }
export const keyOf = (r: Pick<Row, 'box' | 'folder' | 'uid'>) => `${r.box}:${r.folder}:${r.uid}`
/** Boîte reliée avec son compte Google ou Microsoft : l'accès est renouvelé tout seul */
type MConn = Conn & { saved?: number }
const LIVE = new Map<string, MConn>(), WAIT = new Map<string, Promise<string>>()
export const forgetAccess = (id: string) => { LIVE.delete(id) }
/** Transport : le lanceur de cet ordinateur */
export function useMailbox() {
  const { vault, data, store } = useApp()
  const access = (id: string, raw: string): Promise<string> => { const now = LIVE.get(id) ?? JSON.parse(raw) as MConn; if (now.access && (now.exp ?? 0) > Date.now() + 90_000) { LIVE.set(id, now); return Promise.resolve(now.access) } const old = WAIT.get(id); if (old) return old
    const p = (async () => { const { conn } = await local<{ conn: MConn }>('compte/frais', { conn: now }).catch(() => { throw new Error('La connexion à cette boîte a expiré. Relie-la de nouveau dans Connexions.') }), saved = now.saved ?? 0, s = data.secrets.find(x => x.id === id), keep = conn.refresh !== now.refresh && Date.now() - saved > 7 * 864e5; const next = { ...conn, saved: keep ? Date.now() : saved }; LIVE.set(id, next); if (keep && s && vault) { const c = await unseal(vault, s); await store.save('secrets', { ...s, ...await seal(vault, id, { ...c, password: JSON.stringify({ ...next, access: undefined, exp: undefined }) }) }).catch(() => {}) } return conn.access! })().finally(() => WAIT.delete(id)); WAIT.set(id, p); return p }
  const way = !!localToken()
  return { way, async call(box: Secret, q: Pick<MailCall, 'op'> & Partial<MailCall>): Promise<MailAnswer> {
    if (!vault) throw new Error('Ouvre d’abord le coffre')
    const c = await unseal(vault, data.secrets.find(s => s.id === box.id) ?? box), d: MailCall = { host: c.host ?? '', port: +(c.port || 993), user: c.login || box.handle || '', pass: c.password ?? '', ...(c.smtp && { smtp: c.smtp, smtpPort: +(c.smtpPort || 465), ...(c.smtpUser && { smtpUser: c.smtpUser }), ...(c.smtpPass && { smtpPass: c.smtpPass }) }), ...q, ...(q.mail && c.name && { mail: { ...q.mail, name: c.name } }) }
    if (c.oauth && way) { d.pass = ''; d.access = await access(box.id, c.password ?? '{}') }
    if (!way) throw new Error('Pour lire tes mails, ouvre YAK avec « ' + LANCER + ' » sur ton ordinateur.')
    return local<MailAnswer>('mail', d)
  } }
}
/** Réponses commencées : la page Mail et la conversation écrivent dans le même texte */
export const DRAFTS = new Map<string, string>(), HIST = new Map<string, Exchange[]>(), BODIES = new Map<string, MailBody>(), SENT = new Set<string>(), REFS = new Map<string, Row>()
export type OpenMail = { r: Row; b: MailBody; box?: Secret; pid?: string; sample: boolean }
let open: OpenMail | null = null, tick = 0
const subs = new Set<() => void>(), ping = () => { tick++; subs.forEach(f => f()) }
const watch = (f: () => void) => { subs.add(f); return () => { subs.delete(f) } }
export const watchMail = watch
export const setOpenMail = (x: OpenMail | null) => { if (x?.b === open?.b && x?.pid === open?.pid) return; open = x; ping() }
export const openMail = () => open
export const useOpenMail = () => useSyncExternalStore(watch, () => open)
/** Se redessine quand un brouillon change ou qu'une réponse part */
export const useDrafts = () => useSyncExternalStore(watch, () => tick)
export const setDraftOf = (k: string, t: string) => { if ((DRAFTS.get(k) ?? '') === t) return; if (t.trim()) DRAFTS.set(k, t); else DRAFTS.delete(k); ping() }
export const markSent = (k: string) => { SENT.add(k); DRAFTS.delete(k); ping() }
/** Par boîte : mes messages sans réponse et le nombre de fois où j'ai écrit à chacun. Gardé tant que le coffre est ouvert. */
export const WAITS = new Map<string, { at: number; l: Wait[] }>(), WROTE = new Map<string, number>()
export async function readWaits(m: ReturnType<typeof useMailbox>, boxes: Secret[], own: string, force = false): Promise<boolean> { let n = false; await Promise.all(boxes.filter(b => force || Date.now() - (WAITS.get(b.id)?.at ?? 0) > 30 * 60_000).map(async b => { const old = WAITS.get(b.id); WAITS.set(b.id, { at: Date.now(), l: old?.l ?? [] }); try { const r = await m.call(b, { op: 'waits', me: own }); WAITS.set(b.id, { at: Date.now(), l: r.waits ?? [] }); for (const [k, v] of Object.entries(r.wrote ?? {})) WROTE.set(k, Math.max(WROTE.get(k) ?? 0, v)); n = true } catch { /* dossier Envoyés illisible : le tri marche sans */ } })); return n }
export const forgetMail = () => { open = null; [DRAFTS, HIST, BODIES, REFS, LIVE, WAITS, WROTE].forEach(x => x.clear()); ping() }
/** Référence courte donnée à l'IA à la place d'une adresse : m1, m2… */
export const refOf = (r: Row) => { for (const [k, x] of REFS) if (keyOf(x) === keyOf(r)) return k; const k = 'm' + (REFS.size + 1); REFS.set(k, r); return k }
export const replySubject = (s: string) => /^re ?:/i.test(s) ? s : `Re: ${s}`
export const quoteOf = (r: Row, b: MailBody) => `\n\nLe ${new Date(r.at).toLocaleDateString('fr-FR')}, ${r.from} a écrit :\n${b.text.split('\n').slice(0, 60).map(l => '> ' + l).join('\n')}`
export async function bodyOf(m: ReturnType<typeof useMailbox>, r: Row, box: Secret): Promise<MailBody> { const k = keyOf(r), old = BODIES.get(k); if (old) return old; const b = (await m.call(box, { op: 'body', folder: r.folder, uid: r.uid })).body; if (!b) throw new Error('Message introuvable'); BODIES.set(k, b); return b }
/** Envoie une réponse avec signature et message d'origine. Appelé seulement par ton clic sur Envoyer. */
export const sendReply = (m: ReturnType<typeof useMailbox>, box: Secret, r: Row, b: MailBody, text: string, files: MailFile[] = []) => m.call(box, { op: 'send', folder: r.folder, uid: r.uid, mail: { from: box.handle ?? '', to: r.out ? r.mail ?? '' : b.reply ?? r.mail ?? '', subject: replySubject(r.subject), text: text.trimEnd() + (box.sign && !text.includes(box.sign) ? `\n\n${box.sign}` : '') + quoteOf(r, b), reply: b.id, refs: b.refs, ...(files.length && { files: files.map(f => ({ name: f.name, data: f.data })) }) } })
const AI = new Map<string, string>()
/** Écrit une réponse d'agent dans la page Mail. Un texte tapé à la main n'est jamais écrasé sans demande. */
export function writeInPage(k: string, t: string, force = false) { const cur = DRAFTS.get(k); if (cur && cur !== t && cur !== AI.get(k) && !force) return false; AI.set(k, t); setDraftOf(k, t); return true }
/** Cherche dans toutes les boîtes en même temps, du plus récent au plus ancien ; sans mots, les derniers reçus */
export async function searchBoxes(m: ReturnType<typeof useMailbox>, boxes: Secret[], query?: string): Promise<Row[]> {
  const res = await Promise.allSettled(boxes.map(async b => ((await m.call(b, { op: 'list', folder: 'INBOX', query: query || undefined })).list ?? []).map((x): Row => ({ ...x, box: b.id, folder: x.folder ?? 'INBOX' }))))
  if (res.length && res.every(r => r.status === 'rejected')) throw (res[0] as PromiseRejectedResult).reason
  return res.flatMap(r => r.status === 'fulfilled' ? r.value : []).map(r => SENT.has(keyOf(r)) ? { ...r, answered: true } : r).sort((a, b) => b.at.localeCompare(a.at))
}
