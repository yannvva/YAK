import { useEffect, useRef, useSyncExternalStore } from 'react'
import { ring, useApp } from './ctx'
import { bodyOf, DRAFTS, forgetMail, keyOf, SENT, setDraftOf, useMailbox, watchMail, type Row } from './mailbox'
import { useWriter } from './mailer'
import { seal, unseal } from './lib/vault'
import { today } from './lib/logic'
import { mailContext, projectOfMail, sortMail } from './lib/triage'
import { checkReply, DAILY, noNeed, toAnswer, trap, type Mode } from './lib/reponse'
import type { Secret } from './types'

/** Réponses préparées : le mail, son résumé, et ceux où il n'y a rien à répondre */
export const READY = new Map<string, { r: Row; tip: string; pid?: string }>(), SKIP = new Set<string>(), /** envois en cours, pour ne jamais partir deux fois */ FLYING = new Set<string>()
const KEY = 'yak-mail-prets', COUNT = 'yak-mail-jour', MODE = 'yak-mail-auto'
let mode: Mode = (() => { try { const x = localStorage.getItem(MODE); return x === 'oui' || x === 'fond' ? x : 'non' } catch { return 'non' } })(); const subs = new Set<() => void>()
export const setMode = (m: Mode) => { mode = m; try { localStorage.setItem(MODE, m) } catch { /* choix gardé pour cette visite */ } subs.forEach(f => f()) }
export const useMode = () => useSyncExternalStore(f => { subs.add(f); return () => { subs.delete(f) } }, () => mode)
const used = () => { try { const [d, n] = (localStorage.getItem(COUNT) ?? '').split('|'); return d === today() ? +n || 0 : 0 } catch { return 0 } }, use = () => { try { localStorage.setItem(COUNT, `${today()}|${used() + 1}`) } catch { /* sans compteur */ } }
export const leftToday = () => Math.max(0, DAILY - used())
const mark = (k: string, x: { r: Row; tip: string; pid?: string }, text: string) => { READY.set(k, x); setDraftOf(k, text) }
/** Rédige une réponse, ou note qu'il n'y en a pas besoin. Renvoie vrai si un brouillon attend. */
export async function prepareOne(o: { r: Row; box: Secret; pid?: string; m: ReturnType<typeof useMailbox>; writer: ReturnType<typeof useWriter> }): Promise<boolean> {
  const k = keyOf(o.r), b = await bodyOf(o.m, o.r, o.box); if (trap(b.text)) { SKIP.add(k); return false }
  const w = await o.writer.write({ r: o.r, b, box: o.box, pid: o.pid }); if (DRAFTS.has(k)) return false; if (!w.text || noNeed(w.tip)) { SKIP.add(k); return false } mark(k, { r: o.r, tip: w.tip, pid: o.pid }, w.text); return true
}
/** Toujours en place : garde les brouillons chiffrés sur cet ordinateur, et prépare les réponses si tu l'as demandé */
export function MailClock() {
  const { data, vault, demo, store, toast, go } = useApp(), m = useMailbox(), writer = useWriter(), on = useMode() === 'fond', key = useRef(vault), busy = useRef(false), boxes = data.secrets.filter(s => s.type === 'mail'); key.current = vault
  useEffect(() => {
    if (demo || !vault) return; let live = false, t = 0
    const write = async (last = false) => { if (!live || !last && key.current !== vault) return; try { const d = [...DRAFTS].filter(x => x[1].trim() && !SENT.has(x[0])).slice(-60); if (!d.length && !SKIP.size) return localStorage.removeItem(KEY); localStorage.setItem(KEY, JSON.stringify(await seal(vault, KEY, { d: JSON.stringify(d), r: JSON.stringify([...READY].filter(x => d.some(y => y[0] === x[0]))), s: JSON.stringify([...SKIP].slice(-200)) }))) } catch { /* stockage plein ou interdit */ } }
    void (async () => { try { const raw = localStorage.getItem(KEY); if (raw) { const c = await unseal(vault, { id: KEY, ...JSON.parse(raw) } as Secret); if (key.current !== vault) return; for (const [k, x] of JSON.parse(c.r)) READY.set(k, x); for (const k of JSON.parse(c.s)) SKIP.add(k); for (const [k, x] of JSON.parse(c.d)) if (!DRAFTS.has(k)) setDraftOf(k, x) } } catch { /* autre coffre, ou fichier abîmé : on repart à zéro */ } live = true })()
    const off = watchMail(() => { clearTimeout(t); t = window.setTimeout(() => void write(), 600) }), bye = () => { void write() }; addEventListener('pagehide', bye)
    // Coffre refermé : plus aucun mail, ni accès, ne reste en mémoire
    return () => { void write(true); live = false; clearTimeout(t); off(); removeEventListener('pagehide', bye); READY.clear(); SKIP.clear(); forgetMail() }
  }, [vault, demo])
  const run = useRef(async () => {}); run.current = async () => {
    if (busy.current || !vault || !m.way || !writer.ia.brain || !leftToday()) return; busy.current = true
    try {
      const ctx = mailContext(data), got = await Promise.all(boxes.map(async b => { const r = await m.call(b, { op: 'list', folder: 'INBOX' }).catch(() => null); if (!r) return []; const l = (r.list ?? []).map((x): Row => ({ ...x, box: b.id, folder: 'INBOX' })); store.save('sync', { id: 'ml-' + b.id, projectId: b.projectId ?? '', at: new Date().toISOString(), mail: { unread: r.unread ?? 0, top: l.filter(x => !x.seen && sortMail(x, ctx).rank === 'top').length } }).catch(() => {}); return l }))
      // Répondu ailleurs entre-temps : la réponse préparée n'a plus de raison d'être
      for (const r of got.flat()) if (r.answered && READY.has(keyOf(r))) { READY.delete(keyOf(r)); setDraftOf(keyOf(r), '') }
      const l = toAnswer(got.flat().map(r => { const s = sortMail(r, ctx); return { r, top: s.rank === 'top', risk: s.risk || !!trap(r.peek ?? '', s.mass) } }), keyOf, k => DRAFTS.has(k) || SKIP.has(k) || SENT.has(k), Date.now(), 3).slice(0, 5); let n = 0
      for (const r of l) { if (key.current !== vault || !leftToday()) break; const box = boxes.find(b => b.id === r.box)!; use(); if (await prepareOne({ r, box, pid: projectOfMail(r, box, data), m, writer })) n++ }
      if (n) { const t = `${n} réponse${n > 1 ? 's' : ''} prête${n > 1 ? 's' : ''} à relire`; toast(t, false, undefined, () => go('mail/pretes')); ring(t, 'Rien n’est parti. Ouvre YAK, page Mail.', 'mail') }
    } catch { /* boîte ou IA indisponible : on réessaie au prochain passage */ } finally { busy.current = false }
  }
  useEffect(() => { if (!on || demo || !vault || !boxes.length) return; const a = setTimeout(() => void run.current(), 4000), i = setInterval(() => void run.current(), 10 * 60_000); return () => { clearTimeout(a); clearInterval(i) } }, [on, demo, !!vault, boxes.length])
  return null
}
/** Laisse six secondes pour se raviser. Vrai : l'envoi peut partir. */
let waiting = 0; const hold = (e: BeforeUnloadEvent) => { if (waiting) e.preventDefault() }
export function useGrace() {
  const { toast } = useApp()
  return (who: string) => new Promise<boolean>(ok => { waiting++; addEventListener('beforeunload', hold); const end = (v: boolean) => { waiting--; if (!waiting) removeEventListener('beforeunload', hold); ok(v) }, t = setTimeout(() => end(true), 6000); toast(`Envoi à ${who} dans 6 secondes`, false, () => { clearTimeout(t); end(false); toast('Envoi annulé, ta réponse est toujours là') }) })
}
/** Contrôle affiché sous la réponse, avec tout ce que YAK pouvait savoir */
export function useCare(t: string, known: string, files = 0) { const { data } = useApp(); return checkReply(t, known, { files, sums: [...data.money.map(m => m.amount), ...data.items.flatMap(i => [i.price, i.cost].filter((x): x is number => typeof x === 'number'))] }) }
