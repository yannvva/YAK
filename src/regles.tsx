import { useEffect, useRef } from 'react'
import { canRing, newId, ring, useApp, type Change } from './ctx'
import { useRunAct } from './bits'
import { tick, toValidate, type Wait } from './lib/regles'
import { chaseText, signOf } from './lib/invoice'
import { agentsOf } from './lib/presets'
import { today } from './lib/logic'
import { fold } from './lib/quick'
import { redact } from './lib/clean'
import type { Act, Ch, Item, Money } from './types'

/** Horloge des règles : regarde les données à chaque changement, prépare, ou fait seul ce que tu as permis */
export function RuleClock() {
  const { own, store, view, team, toast, apply, go } = useApp(), box = useRef({ own, apply }), done = useRef(new Set<string>()), off = !!view || team?.me.role === 'invite', on = own.items.some(i => i.type === 'regle'); box.current = { own, apply }
  const run = useRef(() => {}); run.current = () => {
      const { own: d, apply: write } = box.current, at = new Date().toISOString(), t = tick(d, today(), at), fresh = (i: Item) => !done.current.has(i.id) && !!done.current.add(i.id), ask = t.ask.filter(fresh), auto = t.auto.filter(fresh), quiet = () => {}
      for (const i of ask) store.save('items', JSON.parse(JSON.stringify(i))).catch(() => { done.current.delete(i.id) })
      for (const i of auto) { const { todo, ...keep } = i, ch = (todo ?? []).flatMap(x => x.ch); write([...ch, { c: 'items', item: JSON.parse(JSON.stringify({ ...keep, todo: todo?.map(x => ({ t: x.t, ch: [] })) })) }] as Change[], undefined, { by: `Règle « ${i.by} »`, why: i.why, say: `Fait seul : ${i.title}${todo?.length ? `, ${todo.map(x => x.t.replace(/^./, c => c.toLowerCase())).join(', ')}` : ''}`, full: true }) }
      for (const i of [...ask, ...auto]) if (i.from === 'sonner' && canRing()) ring(i.title, i.why ?? i.by ?? '', i.id)
      for (const r of t.stop) if (!done.current.has('s' + r.id + r.rule!.since)) { done.current.add('s' + r.id + r.rule!.since); store.patch('items', r.id, { state: 'pause', note: 'Arrêtée après trois refus de suite.' }).catch(quiet); toast(`Règle « ${r.title} » arrêtée : tu as refusé trois fois de suite`) }
      const sent = t.tidy.filter(c => 'part' in c && c.part.state === 'accepte'), back = t.tidy.filter(c => !sent.includes(c)); if (sent.length) write(sent as Change[], undefined, { by: 'YAK', why: 'La relance est partie', say: 'Relance envoyée, proposition close', full: true }); if (back.length) write(back as Change[], undefined, { by: 'YAK', why: 'Le site répond de nouveau', say: 'Bug refermé, le site répond', full: true }); t.drop.forEach(id => done.current.delete(id)); if (t.drop.length) store.remove(t.drop.map(id => ['items', id])).catch(quiet)
      if (auto.length) toast(auto.length === 1 ? `${auto[0].by} : ${auto[0].title}` : `${auto.length} actions faites par tes règles`); else if (ask.length) toast(`${ask.length} chose${ask.length > 1 ? 's' : ''} à valider`, false, undefined, () => go('valider'))
  }
  useEffect(() => { if (off || !on) return; const a = setTimeout(() => run.current(), 1500); return () => clearTimeout(a) }, [off, on, own.items, own.money, own.tasks, own.deadlines, own.checks, own.sync, own.projects, own.docs])
  // Les délais avancent même si rien ne change : même passage, toutes les demi-heures et au retour sur la page
  useEffect(() => { if (off || !on) return; const f = () => { if (document.visibilityState === 'visible') run.current() }, i = setInterval(() => run.current(), 30 * 60_000); document.addEventListener('visibilitychange', f); return () => { clearInterval(i); document.removeEventListener('visibilitychange', f) } }, [off, on])
  return null
}
/** Relance écrite, ouverte dans Mail : tu relis avant d'envoyer */
export function useChase() { const { own: d, setDraft, go } = useApp(); return (bill: Money) => { const t = chaseText(bill, signOf(d, bill), today()), to = d.contacts.find(c => c.email && bill.who && c.name.toLowerCase() === bill.who.toLowerCase())?.email; setDraft({ bill: bill.id, to, subject: t.subject, text: t.body, projectId: bill.projectId }); go('mail') } }
/** Refus gardé : au troisième, la proposition ne revient plus */
export const refusal = (a: Act, agentId: string, at: string, why?: string): Item => ({ id: newId(), type: 'avis', state: 'refuse', title: a.title, agentId, act: { type: a.type, title: a.title, project: a.project, detail: '', date: '' }, decidedAt: new Date().toISOString(), createdAt: at, ...(why && { note: redact(why).slice(0, 300) }) })
export const useWaiting = () => { const { own, view } = useApp(); return view ? 0 : toValidate(own, today()) }
/** Accepter ou refuser, d'où que vienne la proposition */
export function useDecide() {
  const { own: d, apply, save, store, toast } = useApp(), chase = useChase(), act = useRunAct(), now = today()
  const turn = (w: Wait, part: object) => { const c = d.chats.find(x => x.id === w.chat); if (c) store.patch('chats', c.id, { turns: c.turns.map((t, i) => i !== w.turn ? t : { ...t, acts: t.acts!.map((a, k) => k === w.k ? { ...a, ...part } : a) }) }).catch(() => {}) }
  /** Une tâche créée entre-temps, à la main ou ailleurs, n'est pas doublée */
  const twin = (ch: Ch[]) => ch.length === 1 && 'item' in ch[0] && ch[0].c === 'tasks' && d.tasks.some(t => !t.done && t.projectId === (ch[0] as { item: { projectId?: string } }).item.projectId && fold(t.title) === fold((ch[0] as { item: { title: string } }).item.title))
  const plan = (i: Item, off: Set<number>): { l: Change[]; n: number } => {
      const at = new Date().toISOString(), keep = (i.todo ?? []).filter((x, n) => !off.has(n) && !twin(x.ch)), made = new Set(keep.flatMap(x => x.ch.flatMap(c => 'item' in c ? [c.item.id as string] : []))), gone = new Set((i.todo ?? []).flatMap(x => x.ch.flatMap(c => 'item' in c && !made.has(c.item.id) ? [c.item.id as string] : [])))
      // Une ligne retirée ne laisse pas de lien vers une fiche qui n'existe pas ; une date passée devient aujourd'hui
      const fix = (c: Ch): Ch => 'item' in c ? { ...c, item: JSON.parse(JSON.stringify({ ...c.item, ...(gone.has(c.item.site) && { site: undefined }), ...(c.c === 'tasks' && c.item.due && c.item.due < now && { due: now }) })) } : c
      // Une relance n'est comptée qu'une fois le mail parti : en attendant, elle reste à valider
      const mail = i.bill && d.money.some(m => m.id === i.bill); return { n: keep.length, l: [...keep.flatMap(x => x.ch.map(fix)), ...(mail && !i.todo?.length ? [] : [{ c: 'items', id: i.id, part: mail ? { todo: undefined } : { state: 'accepte', decidedAt: at, todo: keep.map(x => ({ t: x.t, ch: [] })) } }])] as Change[] }
  }
  return {
    accept(i: Item, off: Set<number> = new Set()) {
      const { l, n } = plan(i, off)
      const bill = i.bill && d.money.find(m => m.id === i.bill); if (l.length) apply(l, bill ? undefined : i.todo?.length ? `${i.title} : ${n} étape${n > 1 ? 's' : ''} faite${n > 1 ? 's' : ''}` : 'Vu', { by: `Règle « ${i.by} »`, why: `${i.why ?? ''} Accepté par toi.`.trim(), say: `Proposition acceptée : ${i.title}`, full: true })
      if (bill) chase(bill)
    },
    /** Toutes les propositions simples d'un coup, en un seul geste annulable */
    acceptMany(l: Item[]) { const seen = new Set<string>(), ch = l.flatMap(i => plan(i, new Set()).l).filter(c => !('item' in c) || c.c !== 'tasks' || !!(c.item as { needs?: string[] }).needs || (k => !seen.has(k) && !!seen.add(k))(`${(c.item as { projectId?: string }).projectId}|${fold((c.item as { title: string }).title)}`)); apply(ch, `${l.length} proposition${l.length > 1 ? 's' : ''} acceptée${l.length > 1 ? 's' : ''}`, { by: 'Règles', why: 'Accepté par toi', say: `${l.length} propositions acceptées`, full: true }) },
    refuse(i: Item, why?: string) { apply([{ c: 'items', id: i.id, part: { state: 'refuse', decidedAt: new Date().toISOString(), todo: undefined, ...(why && { note: redact(why).slice(0, 300) }) } }] as Change[], 'Proposition refusée') },
    acceptAct(w: Wait) { const name = agentsOf(d).find(a => a.id === w.agentId)?.name ?? 'Agent'; if (act(w.a, w.agentId.startsWith('p-') ? w.agentId.slice(2) : undefined, { by: name, why: 'Accepté par toi' })) turn(w, { done: true }) },
    acceptAll(l: Wait[]) {
      const ok = l.filter(w => act(w.a, w.agentId.startsWith('p-') ? w.agentId.slice(2) : undefined, { by: agentsOf(d).find(a => a.id === w.agentId)?.name ?? 'Agent', why: 'Accepté par toi', quiet: true }))
      for (const c of d.chats) { const mine = new Set(ok.filter(w => w.chat === c.id).map(w => `${w.turn}.${w.k}`)); if (mine.size) store.patch('chats', c.id, { turns: c.turns.map((t, i) => t.acts ? { ...t, acts: t.acts.map((a, k) => mine.has(`${i}.${k}`) ? { ...a, done: true } : a) } : t) }).catch(() => {}) }
      toast(`${ok.length} action${ok.length > 1 ? 's' : ''} faite${ok.length > 1 ? 's' : ''}${ok.length < l.length ? `, ${l.length - ok.length} à revoir` : ''}`)
    },
    sent(w: Wait, text: string) { turn(w, { done: true, detail: text }) },
    refuseAct(w: Wait, why?: string) { turn(w, { refused: true }); save('items', refusal(w.a, w.agentId, w.at, why)); toast('Refusé. Au bout de trois fois, cette proposition ne revient plus.') },
  }
}
