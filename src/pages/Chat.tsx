import { useEffect, useRef, useState, type FormEvent } from 'react'
import { Brain, CalendarPlus, Check, Copy, History as HistoryI, ListPlus, Mail, Megaphone, MessageSquarePlus, NotebookPen, Paperclip, Search, Send, Settings2, Square, Trash2, X } from 'lucide-react'
import { newId, useApp } from '../ctx'
import { Empty, IconBtn, when } from '../ui'
import { CX } from '../connect'
import { UnlockModal, useCopy } from './Vault'
import { unseal } from '../lib/vault'
import { askClaude, askServer, autoModel, CLAUDE, direct, dossier, rules, shorten, type Answer, type Wire } from '../lib/ai'
import { fiches, findProject, foundText, lookup, lookupAll, pickSkills, recall, tokens, type Context, type Found } from '../lib/context'
import { skillsOf } from '../lib/presets'
import { facts, reply } from '../lib/answer'
import { inert } from '../lib/clean'
import { fold } from '../lib/quick'
import { local } from '../lib/local'
import { ago, today } from '../lib/logic'
import type { Act, Agent, AiServer, Chat, Data, Project, Skill, Turn } from '../types'

export const bridge: Wire = (url, { key, body, signal }) => local('ia', { url, key, body }, undefined, signal)
export const wireOf = (s: Pick<AiServer, 'via'>) => s.via ? bridge : direct
/** Le cerveau d'un agent : celui choisi, sinon le premier relié */
export function useBrain(ag: Agent) {
  const { data } = useApp(), claude = data.secrets.some(s => s.id === CX.claude), own = data.ai.find(s => s.id === ag.brain) ?? (ag.brain !== 'claude' || !claude ? data.ai[0] : undefined)
  return own ? { kind: 'own' as const, own, name: own.name } : claude ? { kind: 'claude' as const, name: 'Claude' } : null
}
/** Une seule question, sans conversation : utilisé là où l'agent aide sur place (mail) */
export function useAsk(ag: Agent) {
  const { own: data, vault, save, patch } = useApp(), brain = useBrain(ag), now = today(), month = now.slice(0, 7), usage = data.usage.find(u => u.id === `${month}-${ag.id}`)
  return { brain, async ask(q: string, opt: { attach?: { title: string; text: string }; bare?: boolean; /** texte qui sert à choisir les fiches utiles */ about?: string; pid?: string } = {}): Promise<Answer> {
    if (!brain) throw new Error('Relie d’abord Claude ou ton serveur IA dans Réglages, Intelligence artificielle.')
    if (ag.cap && (usage?.input ?? 0) + (usage?.output ?? 0) >= ag.cap) throw new Error('Le budget mensuel de cet agent est atteint.')
    if (!vault) throw new Error('Ouvre d’abord le coffre')
    const about = `${q}\n${opt.about ?? ''}`, p = data.projects.find(x => x.id === opt.pid), skills = opt.bare ? [] : pickSkills(ag, skillsOf(data), about, []), ctx = opt.bare ? { text: '', projects: [] as string[] } : fiches(ag, data, opt.about ?? q, now), mem = opt.bare ? [] : recall(ag, data.memories, about, ctx.projects, Math.round(ag.budget * .25)), near = p && opt.about ? lookup(p, data, opt.about, 6, 900) : [], query = { system: rules(ag, skills), context: dossier(ctx.text, mem, now, opt.attach), turns: [{ role: 'user' as const, content: near.length ? `<extraits_du_dossier>\n${inert(foundText(near))}\n</extraits_du_dossier>\n\n${q}` : q }] }; let r: Answer
    if (brain.kind === 'claude') r = await askClaude((await unseal(vault, data.secrets.find(s => s.id === CX.claude)!)).password, !ag.model || ag.model === 'auto' || !CLAUDE[ag.model] ? opt.bare ? 'claude-haiku-5-5' : autoModel(q, skills.length, !!opt.attach) : ag.model, query)
    else { const s = brain.own, sec = data.secrets.find(x => x.id === 'cx-ai-' + s.id); r = await askServer(s, sec ? (await unseal(vault, sec)).password : undefined, ag.brain === s.id && ag.model && s.models?.includes(ag.model) ? ag.model : s.model, query, wireOf(s), json => patch('ai', s.id, { json })) }
    save('usage', { id: `${month}-${ag.id}`, month, agentId: ag.id, calls: (usage?.calls ?? 0) + 1, input: (usage?.input ?? 0) + r.use.input, cached: (usage?.cached ?? 0) + r.use.cached, output: (usage?.output ?? 0) + r.use.output, cost: (usage?.cost ?? 0) + (r.use.cost ?? 0) })
    return r
  } }
}
/** Empreinte des données lues par l'agent : elle change dès qu'une facture est payée ou une tâche ajoutée */
const print = (d: Data, ag: Agent) => { const s = JSON.stringify([ag, d.projects, d.tasks, d.money, d.items, d.deadlines, d.follows, d.notes, d.memories]); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return `${s.length}.${h}` }
const money = (c: number) => c < .01 ? 'moins de 0,01 $' : `${c.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} $`
const nb = (n: number) => n.toLocaleString('fr-FR')

/** Exécute une action proposée, une fois validée par toi ; renvoie false si elle ne peut pas l'être */
export function useRunAct() {
  const { data, save, toast, go, setDraft } = useApp()
  return (a: Act, here?: string): boolean => {
    const named = a.project && a.project !== 'sans projet', pid = (named && findProject(a.project!, data.projects)) || here, base = { id: newId(), createdAt: new Date().toISOString(), projectId: pid }
    if (named && !pid) toast(`Projet « ${a.project} » non reconnu : à classer ensuite`, true)
    if (a.type === 'deadline' && !a.date) { toast('Cette échéance n’a pas de date : demande-la à l’agent', true); return false }
    if (a.type === 'note' && !pid) { toast('Choisis un projet : cette note n’en cite aucun', true); return false }
    if (a.type === 'task') save('tasks', { ...base, title: a.title, note: a.detail || undefined, due: a.date || undefined, done: false }, 'Tâche ajoutée')
    if (a.type === 'deadline') save('deadlines', { ...base, title: a.title, date: a.date!, anchor: a.date, category: 'Administratif', repeat: 'none', done: false }, 'Échéance ajoutée')
    if (a.type === 'note') save('notes', { ...base, title: a.title, body: a.detail ?? '', updatedAt: base.createdAt }, 'Note ajoutée')
    if (a.type === 'post') save('items', { ...base, type: 'post', state: a.date ? 'prepa' : 'idee', title: a.title, body: a.detail || undefined, start: a.date || undefined }, 'Publication ajoutée')
    if (a.type === 'memory') save('memories', { id: base.id, createdAt: base.createdAt, text: a.title, kind: 'decision', projectId: pid }, 'Gardé en mémoire')
    // L'adresse du destinataire est retrouvée ici, dans tes contacts : l'IA ne l'a jamais vue
    if (a.type === 'mail') { const to = a.to && data.contacts.find(c => c.email && (fold(c.name) === fold(a.to!) || fold(c.name).includes(fold(a.to!))))?.email; setDraft({ subject: a.title, text: a.detail, projectId: pid, to: to || undefined }); go('mail') }
    return true
  }
}
type Frozen = { named: string[]; sign: string; doc?: { title: string; text: string }; chat: string; system: string; context: string; ctx: Context; skills: Skill[]; mem: number }
export function ChatPanel({ agent: ag, project: p, onSetup, ideas }: { agent: Agent; project?: Project; onSetup?(): void; ideas: string[] }) {
  const { own: data, demo, vault, save, patch, remove, go, attach, setAttach } = useApp(), brain = useBrain(ag), doAct = useRunAct(), copy = useCopy(), now = today()
  const chats = data.chats.filter(c => c.agentId === ag.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [sel, setSel] = useState<string>(chats[0] && Date.now() - +new Date(chats[0].updatedAt) < 864e5 ? chats[0].id : ''), chat = chats.find(c => c.id === sel)
  const [q, setQ] = useState(''), [busy, setBusy] = useState(false), [wait, setWait] = useState(''), [err, setErr] = useState(''), [ask, setAsk] = useState(false), [list, setList] = useState(false), [forced, setForced] = useState<string[]>([]), stop = useRef<AbortController>(undefined), frozen = useRef<Frozen>(undefined), end = useRef<HTMLDivElement>(null), all = skillsOf(data).filter(s => !s.off && (!ag.skills || ag.skills.includes(s.id)))
  useEffect(() => { const box = end.current?.parentElement, q = box && [...box.querySelectorAll('.me')].at(-1), tall = q && end.current!.getBoundingClientRect().top - q.getBoundingClientRect().top > innerHeight * .6
    // Réponse longue : on montre son début, pas sa fin
    ;(tall ? q : end.current)?.scrollIntoView({ block: tall ? 'start' : 'nearest' }) }, [chat?.turns.length, busy])
  useEffect(() => { if (attach?.ask) setQ(attach.ask) }, [attach])
  useEffect(() => () => stop.current?.abort(), [])
  const month = now.slice(0, 7), usage = data.usage.find(u => u.id === `${month}-${ag.id}`), used = (usage?.input ?? 0) + (usage?.output ?? 0), full = !!ag.cap && used >= ag.cap
  const [docName, setDocName] = useState(''), count = (u: Answer['use']) => save('usage', { id: `${month}-${ag.id}`, month, agentId: ag.id, calls: (usage?.calls ?? 0) + 1, input: (usage?.input ?? 0) + u.input, cached: (usage?.cached ?? 0) + u.cached, output: (usage?.output ?? 0) + u.output, cost: (usage?.cost ?? 0) + (u.cost ?? 0) })
  async function send(e?: FormEvent, text = q) {
    e?.preventDefault(); const c = text.trim(); if (!c || busy) return
    if (full) return setErr('Le budget mensuel de cet agent est atteint. Augmente-le dans ses réglages.')
    if (brain && !demo && !vault) return setAsk(true)
    setErr(''); setQ(''); const at = new Date().toISOString(), id = chat?.id ?? newId(), old = chat?.turns ?? [], quick = attach ? null : reply(c, data, now, p?.id), found: Found[] = p ? lookup(p, data, c) : lookupAll(data, c).slice(0, 8), me: Turn = { role: 'user', content: c, at }
    const put = (turns: Turn[]) => { save('chats', { id, agentId: ag.id, title: chat?.title ?? c.slice(0, 80), turns: turns.slice(-60), updatedAt: new Date().toISOString(), createdAt: chat?.createdAt ?? at }); setSel(id) }
    const links = quick?.links.length ? quick.links : found.map(x => ({ title: x.title, page: p ? `projet/${p.id}/${x.page}` : x.page }))
    // Sans IA reliée, l'expert cherche quand même dans le dossier et montre ce qu'il trouve
    if (!brain || demo) { put([...old, me, { role: 'assistant', at: new Date().toISOString(), content: quick ? quick.text : found.length ? `Voici ce que contiennent tes dossiers à ce sujet :\n\n${found.slice(0, 5).map(x => `${x.title}${x.text ? `\n${x.text.slice(0, 400)}` : ''}`).join('\n\n')}` : `Je ne trouve rien à ce sujet${p ? ' dans ce dossier' : ''}. Essaie par exemple « prépare ma semaine » ou « qui dois-je relancer ». Pour rédiger ou analyser un sujet libre, relie Claude ou ton serveur IA.`, acts: quick?.acts.length ? quick.acts : undefined, found: links }]); return }
    setWait(c); setBusy(true); const ctl = stop.current = new AbortController()
    try {
      // Les dossiers sont lus une fois par conversation : la suite est relue depuis le cache, bien moins chère
      let f = frozen.current
      const ctx = fiches(ag, data, c, now, f?.chat === id ? f.named : []), doc = attach ? { title: attach.title, text: attach.text.slice(0, 24_000) } : f?.chat === id ? f.doc : undefined, sign = now + print(data, ag)
      // Les dossiers sont relus si tu parles d'un autre projet, si tes données ont changé ou si tu ajoutes un document
      if (!f || f.chat !== id || ctx.named.join() !== f.named.join() || sign !== f.sign || attach || forced.length) {
        const skills = pickSkills(ag, skillsOf(data), c, forced), mem = recall(ag, data.memories, c, ctx.projects, Math.round(ag.budget * .25))
        f = frozen.current = { named: ctx.named, sign, doc, chat: id, system: rules(ag, skills), context: dossier(ctx.text, mem, now, doc), ctx, skills, mem: mem.length }
      }
      const turns = shorten([...old, me]), last = turns[turns.length - 1]
      const sums = facts(c, data, now, p?.id)
      last.content = `${sums ? `<calcul_yak>\n${inert(sums)}\n</calcul_yak>\n\n` : ''}${found.length ? `<extraits_du_dossier>\n${inert(foundText(found))}\n</extraits_du_dossier>\n\n` : ''}${c}`
      const query = { system: f.system, context: f.context, turns, signal: ctl.signal }; let r: Answer
      if (brain.kind === 'claude') {
        const key = (await unseal(vault!, data.secrets.find(s => s.id === CX.claude)!)).password, m = !ag.model || ag.model === 'auto' || !CLAUDE[ag.model] ? autoModel(c, f.skills.length, !!attach) : ag.model
        r = await askClaude(key, m, query)
      } else {
        const s = brain.own, sec = data.secrets.find(x => x.id === 'cx-ai-' + s.id), key = sec ? (await unseal(vault!, sec)).password : undefined
        r = await askServer(s, key, ag.brain === s.id && ag.model && s.models?.includes(ag.model) ? ag.model : s.model, query, wireOf(s), json => patch('ai', s.id, { json }))
      }
      put([...old, me, { role: 'assistant', content: r.answer, at: new Date().toISOString(), acts: r.acts.length ? r.acts : undefined, use: r.use, found: links.length ? links : undefined, parts: [...f.ctx.parts, ...f.skills.map(s => `Savoir-faire : ${s.name}`), ...(f.mem ? [`Mémoire : ${f.mem} élément${f.mem > 1 ? 's' : ''}`] : []), ...(f.doc ? [`Pièce jointe : ${f.doc.title}`] : [])] }])
      if (attach) setAttach(null); setDocName(f.doc?.title ?? '')
      count(r.use)
      setForced([])
    } catch (x) { if ((x as { use?: Answer['use'] }).use) count((x as { use: Answer['use'] }).use); setErr((x as Error).message); setQ(c) } finally { setBusy(false); setWait('') }
  }
  function run(a: Act, ti: number, ai: number) { if (doAct(a, p?.id) && chat) patch('chats', chat.id, { turns: chat.turns.map((t, i) => i !== ti ? t : { ...t, acts: t.acts!.map((x, k) => k === ai ? { ...x, done: true } : x) }) }) }
  const turns = chat?.turns ?? [], fresh = () => { setSel(''); setErr(''); setAttach(null); setDocName(''); frozen.current = undefined; setList(false) }
  return <section className="card chat"><header><div className="mhead"><h2>{ag.name}</h2><p>{brain ? `${brain.name}${brain.kind === 'claude' ? `, ${ag.model && ag.model !== 'auto' ? CLAUDE[ag.model]?.name : 'modèle choisi selon la demande'}` : `, ${ag.brain === brain.own.id && ag.model && brain.own.models?.includes(ag.model) ? ag.model : brain.own.model}`}` : 'Répond avec tes données, sans IA et sans coût'}</p></div>
      <span className="btns">{chats.length > 0 && <IconBtn icon={HistoryI} label="Conversations" onClick={() => setList(!list)} />}<IconBtn icon={MessageSquarePlus} label="Nouvelle conversation" onClick={fresh} />{onSetup && <IconBtn icon={Settings2} label={'Configurer ' + ag.name} onClick={onSetup} />}</span></header>
    {!brain && <p className="note">Il calcule, cherche et prépare des actions. Pour rédiger ou analyser un sujet libre, <button className="link" onClick={() => go('reglages/ia')}>relie une IA</button>.</p>}
    {list ? <ul className="mini">{chats.map(c => <li key={c.id}><button className="grow" onClick={() => { setSel(c.id); setList(false); frozen.current = undefined }}>{c.title}<small>{ago(c.updatedAt)}, {c.turns.length} messages</small></button><IconBtn icon={Trash2} danger label={'Supprimer : ' + c.title} onClick={() => remove([['chats', c.id]], 'Conversation supprimée')} /></li>)}</ul> : <>
      <div className="talk" aria-live="polite">{!turns.length && !busy && <Empty>{p ? `Pose une question sur ${p.name}. L’expert cherche dans les tâches, notes, factures, produits, commits et l’historique de ce dossier, et de lui seul.` : 'Pose une question sur tes projets : argent, factures, tâches, ventes, stocks, sites, code, réseaux. Tu obtiens une réponse, d’où elle vient et quoi faire.'}</Empty>}
        {turns.map((t, i) => t.role === 'user' ? <p key={i} className="me">{t.content}</p> : <div key={i} className="ai"><p className="pre">{t.content}</p>
          {t.acts?.map((a, k) => <ActCard key={k} a={a} onRun={() => run(a, i, k)} />)}
          {!!t.found?.length && <div className="found"><Search size={15} aria-hidden /><span className="sr">Ouvrir : </span>{[...new Map(t.found.map(f => [f.title, f])).values()].slice(0, 6).map(f => <button key={f.title} className="chip sm" onClick={() => go(f.page.includes('/') || !p ? f.page : `projet/${p.id}/${f.page}`)}>{f.title.length > 44 ? f.title.slice(0, 43) + '…' : f.title}</button>)}</div>}
          <div className="foot3"><button className="link" onClick={() => copy(t.content, 'Réponse')}><Copy size={15} aria-hidden />Copier</button>{t.use && <details><summary>{nb(t.use.input + t.use.output)} jetons{t.use.cost !== null && `, ${money(t.use.cost)}`}</summary><p>{CLAUDE[t.use.model]?.name ?? t.use.model} : {nb(t.use.input)} lus{t.use.cached > 0 && `, dont ${nb(t.use.cached)} depuis le cache`}, {nb(t.use.output)} écrits.{t.parts?.length ? ` Joint : ${t.parts.join(', ')}.` : ''}</p></details>}</div></div>)}
        {busy && <><p className="me">{wait}</p><p className="quiet typing"><i /><i /><i /><span>{ag.name} lit {p ? 'le dossier' : 'tes dossiers'}</span></p></>}<div ref={end} /></div>
      {!turns.length && !busy && <div className="chips">{ideas.map(i => <button className="chip" key={i} onClick={() => send(undefined, i)}>{i}</button>)}</div>}</>}
    {err && <p className="err" role="alert">{err}</p>}
    {!attach && docName && <p className="attach"><Paperclip size={16} aria-hidden /><span className="grow">{docName}<small>Dans cette conversation</small></span><IconBtn icon={X} label="Retirer le document de la conversation" onClick={() => { frozen.current = undefined; setDocName('') }} /></p>}
    {attach && <p className="attach"><Paperclip size={16} aria-hidden /><span className="grow">{attach.title}<small>{nb(tokens(attach.text.slice(0, 24_000)))} jetons environ</small></span><IconBtn icon={X} label="Retirer la pièce" onClick={() => setAttach(null)} /></p>}
    <form className="ask" onSubmit={send}><textarea rows={2} aria-label={'Message à ' + ag.name} placeholder={p ? `Demande à l’expert de ${p.name}` : 'Écris ta demande'} value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
      <div className="askbar">{all.length > 0 && brain && <select className="slim" aria-label="Savoir-faire à utiliser" value={forced[0] ?? ''} onChange={e => setForced(e.target.value ? [e.target.value] : [])}><option value="">Savoir-faire : automatique</option>{all.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select>}<span className="quiet grow">{ag.cap ? `${nb(used)} jetons sur ${nb(ag.cap)} ce mois-ci` : ''}</span>{busy ? <button type="button" className="btn ghost" onClick={() => stop.current?.abort()}><Square size={15} />Arrêter</button> : <button className="btn" disabled={!q.trim()}><Send size={16} aria-hidden />Envoyer</button>}</div></form>
    {ask && <UnlockModal onClose={() => setAsk(false)} />}</section>
}
const ACT = { task: [ListPlus, 'Tâche'], post: [Megaphone, 'Publication'], deadline: [CalendarPlus, 'Échéance'], note: [NotebookPen, 'Note'], memory: [Brain, 'À retenir'], mail: [Mail, 'Mail prêt'] } as const
export function ActCard({ a, onRun }: { a: Act; onRun(): void }) {
  const [I, l] = ACT[a.type]
  return <div className="act"><I size={18} aria-hidden /><span className="grow"><b>{a.title}</b><small>{[l, a.type === 'mail' && a.to && `pour ${a.to}`, a.project !== 'sans projet' && a.project, a.date && when(a.date)].filter(Boolean).join(', ')}</small>{a.detail && <span className="adetail">{a.detail}</span>}</span>{a.done ? <span className="pill good"><Check size={14} aria-hidden />Fait</span> : <button className="btn ghost sm" onClick={onRun}>{a.type === 'mail' ? 'Ouvrir' : a.type === 'memory' ? 'Retenir' : 'Ajouter'}</button>}</div>
}
export type { Chat }
