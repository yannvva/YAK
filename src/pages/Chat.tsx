import { useAccounts } from '../wallet'
import { useEngine } from '../ask'
import { Suspense, useEffect, useMemo, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { later } from '../later'
import { useAddFinding } from './Todo'
import { runAgent, type AgentId } from '../lib/agents'
import { Plug, Copy, Mail as MailI, History as HistoryI, Lightbulb, MessageSquarePlus, Paperclip, Search, Send, Settings2, Square, Trash2, X, ArrowLeft, ArrowUpRight, Check, ListPlus, type LucideIcon } from 'lucide-react'
import { newId, useApp } from '../ctx'
import { Empty, IconBtn } from '../ui'
import { UnlockModal } from './Unlock'
import { CLAUDE, dossier, mayWrite, rules, shorten, type Answer } from '../lib/ai'
import { fiches, findProject, foundText, lookup, lookupAll, pickSkills, recall, tokens, type Context, type Found } from '../lib/context'
import { skillsOf } from '../lib/presets'
import { facts, reply } from '../lib/answer'
import { inert } from '../lib/clean'
import { ago, today } from '../lib/logic'
import type { Act, Agent, Data, Project, Skill, Turn } from '../types'
import { ActCard, useCopy, useRunAct, useUndo, type Undo } from '../bits'
import { Rich } from '../rich'
import { useKept } from '../ui'
import { findTargets } from '../lib/change'
import { pageTabs, pageText, readPage, urlsIn } from '../lib/web'
import { Select } from '../select'
import { MailCard } from '../MailCard'
import { useWriter } from '../mailer'
import { mailWish, refIn } from '../lib/mailask'
import { bodyOf, DRAFTS, keyOf, refOf, REFS, searchBoxes, useMailbox, useOpenMail, writeInPage, type Row } from '../mailbox'
import { mailContext, projectOfMail, repliesFor, sortMail } from '../lib/triage'

/** Empreinte des données lues par l'agent : elle change dès qu'une facture est payée ou une tâche ajoutée */
const print = (d: Data, ag: Agent) => { const s = JSON.stringify([ag, d.projects, d.tasks, d.money, d.items, d.deadlines, d.follows, d.notes, d.memories]); let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return `${s.length}.${h}` }
const money = (c: number) => c < .01 ? 'moins de 0,01 $' : `${c.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} $`
const nb = (n: number) => n.toLocaleString('fr-FR')

type Frozen = { named: string[]; sign: string; doc?: { title: string; text: string }; chat: string; system: string; context: string; ctx: Context; skills: Skill[]; mem: number }
/** IA proposée en premier : ton serveur s'il est configuré, sinon DeepSeek */
const HOME_IA = String(import.meta.env.VITE_IA_NOM || 'DeepSeek')
const ServerForm = later(() => import('./AiSettings'), 'ServerForm')
/** Annulations gardées le temps de la visite, par réponse et par action */
const UNDO = new Map<string, Undo[]>()
export function ChatPanel({ agent: ag, project: p, onSetup, ideas, dock, page, face: Face, role }: { agent: Agent; project?: Project; onSetup?(): void; ideas: string[]; /** dans le panneau présent partout */ dock?: ReactNode; /** page entière : visage de l'agent et son rôle en une ligne */ face?: LucideIcon; role?: string; /** page ouverte, dite à l'agent */ page?: string }) {
  const { own: data, demo, vault, save, patch, remove, go, attach, setAttach } = useApp(), eng = useEngine(ag), writer = useWriter(), mb = useMailbox(), seen0 = useOpenMail(), mailOn = page ? seen0 : null, brain = eng.chain[0] ?? null, relay = useAccounts(), [doing, setDoing] = useState(''), doAct = useRunAct(), undo = useUndo(), [auto, setAuto] = useKept<'oui' | 'non'>('yak-agir', 'oui', ['oui', 'non']), copy = useCopy(), now = today()
  const chats = data.chats.filter(c => c.agentId === ag.id).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)), [sel, setSel] = useState<string>(chats[0] && Date.now() - +new Date(chats[0].updatedAt) < 864e5 ? chats[0].id : ''), chat = chats.find(c => c.id === sel)
  const [q, setQ] = useState(''), [busy, setBusy] = useState(false), [wait, setWait] = useState(''), [err, setErr] = useState(''), [ask, setAsk] = useState(false), [tie, setTie] = useState(false), [list, setList] = useState(false), [forced, setForced] = useState<string[]>([]), stop = useRef<AbortController>(undefined), frozen = useRef<Frozen>(undefined), end = useRef<HTMLDivElement>(null), all = skillsOf(data).filter(s => !s.off && (!ag.skills || ag.skills.includes(s.id)))
  useEffect(() => { if (!chat?.turns.length && !busy) return; const box = end.current?.parentElement, q = box && [...box.querySelectorAll('.me')].at(-1), tall = q && end.current!.getBoundingClientRect().top - q.getBoundingClientRect().top > innerHeight * .6
    // Réponse longue : on montre son début, pas sa fin
    ;(tall ? q : end.current)?.scrollIntoView({ block: tall ? 'start' : 'nearest' }) }, [chat?.turns.length, busy])
  // Page entière : la conversation remplit l'écran, la case de message reste toujours visible
  const frame = useRef<HTMLElement>(null)
  useEffect(() => { const el = frame.current; if (!Face || !el) return; const f = () => el.style.setProperty('--haut', `${Math.round(el.getBoundingClientRect().top + scrollY)}px`); f(); const o = new ResizeObserver(f); if (el.parentElement?.parentElement) o.observe(el.parentElement.parentElement); addEventListener('resize', f); return () => { o.disconnect(); removeEventListener('resize', f) } }, [!!Face])
  const addF = useAddFinding(), hints = useMemo(() => { const m: Record<string, AgentId> = { 'a-client': 'clients', 'a-mail': 'clients', 'a-btp': 'terrain', 'a-web': 'code', 'a-gestion': 'admin' }; return runAgent(p ? 'matin' : m[ag.id] ?? 'matin', data, now, 12).filter(f => (!p || f.projectId === p.id) && f.level !== 'info').slice(0, 3) }, [data, ag.id])
  useEffect(() => { if (attach?.ask) setQ(attach.ask) }, [attach])
  useEffect(() => () => stop.current?.abort(), [])
  // Le coffre vient de s'ouvrir : la question en attente part toute seule
  useEffect(() => { if (vault && ask) { setAsk(false); if (q.trim()) send() } }, [vault])
  const month = now.slice(0, 7), usage = data.usage.find(u => u.id === `${month}-${ag.id}`), used = (usage?.input ?? 0) + (usage?.output ?? 0), full = !!ag.cap && used >= ag.cap
  const [docName, setDocName] = useState(''), count = (u: Answer['use']) => save('usage', { id: `${month}-${ag.id}`, month, agentId: ag.id, calls: (usage?.calls ?? 0) + 1, input: (usage?.input ?? 0) + u.input, cached: (usage?.cached ?? 0) + u.cached, output: (usage?.output ?? 0) + u.output, cost: (usage?.cost ?? 0) + (u.cost ?? 0) })
  /** Fait tout de suite ce qui est sûr et réversible. Suppressions et mails attendent ; rien de lu ailleurs ne déclenche seul une action. */
  const act = (l: Act[], at: string, safe: boolean): Act[] => l.filter(a => mayWrite(ag, a.type)).map((a, k) => { if (!safe || auto !== 'oui' || a.type === 'mail' || a.type === 'delete' || a.type === 'update' && findTargets(data, a.title, findProject(a.project || 'sans projet', data.projects) || undefined).length !== 1) return a; const log: Undo[] = []; if (!doAct(a, p?.id, { log, quiet: true, by: ag.name })) return a; if (log.length) UNDO.set(at + k, log); return { ...a, done: true, auto: true } })
  /** Une réponse proposée par l'agent retrouve son message, et s'écrit dans la page */
  const link = (a: Act): Act => { if (a.type !== 'mail') return a; const r = REFS.get(refIn(a.set) ?? ''); if (!r) return a; writeInPage(keyOf(r), a.detail); return { ...a, mail: r, set: undefined } }
  /** Rédige une ou plusieurs réponses en un seul appel par mail, et les pose dans la page Mail. L'envoi reste ton clic. */
  async function answerMail(c: string, w: NonNullable<ReturnType<typeof mailWish>>, turns: Turn[], put: (t: Turn[]) => void): Promise<boolean> {
    const boxes = data.secrets.filter(s => s.type === 'mail'), say = (content: string, acts?: Act[], parts?: string[]) => put([...turns, { role: 'assistant', at: new Date().toISOString(), content, acts, parts, by: writer.ia.brain?.name }]), one = !('all' in w && w.all), who = w.kind === 'repondre' ? w.who : undefined
    const card = (r: Row, text: string): Act => ({ type: 'mail', title: r.subject, detail: text, project: '', date: '', to: r.from, mail: r })
    // Sans IA, une réponse prête selon le sujet du message ouvert
    if (!writer.ia.brain || demo) { if (!mailOn || !one || who) return false; const l = repliesFor(sortMail(mailOn.r, mailContext(data)).topic), text = l[0]?.text ?? ''; if (!text) return false; writeInPage(keyOf(mailOn.r), text); say('Voici une réponse type, écrite dans la page. Relie une IA pour une réponse sur mesure.', [card(mailOn.r, text)]); return true }
    setWait(c); setBusy(true); const ctl = stop.current = new AbortController()
    try {
      let todo: Row[]
      if (mailOn && one && (!who || mailOn.r.from.toLowerCase().includes(who))) todo = [mailOn.r]
      else { setDoing(who ? `le mail de ${who}` : 'tes mails à traiter'); const ctx = mailContext(data), l = (await searchBoxes(mb, boxes, who)).filter(r => !r.bulk && r.mail), wait = l.filter(r => !r.answered); todo = who ? (wait.length ? wait : l).slice(0, 1) : wait.filter(r => { const s = sortMail(r, ctx); return s.rank === 'top' && !s.risk }).slice(0, one ? 1 : 5); if (!todo.length) { if (who) return false; say(one ? 'Aucun mail important n’attend de réponse.' : 'Tout est à jour : aucun mail important n’attend de réponse.'); return true } }
      if (ctl.signal.aborted) return true
      let n = 0; setDoing(todo.length > 1 ? `réponse 0 sur ${todo.length}` : `réponse à ${todo[0].from}`)
      const res = await Promise.allSettled(todo.map(async r => { const box = boxes.find(b => b.id === r.box), b = mailOn && keyOf(mailOn.r) === keyOf(r) ? mailOn.b : await bodyOf(mb, r, box!), was = DRAFTS.get(keyOf(r)), x = await writer.write({ r, b, box, pid: projectOfMail(r, box, data) ?? p?.id, hint: was ? `${c}\n\nMa réponse actuelle, à modifier selon cette demande en gardant le reste :\n${was}` : c }); if (todo.length > 1) setDoing(`réponse ${++n} sur ${todo.length}`); return { r, x } }))
      if (ctl.signal.aborted) return true
      const ok = res.flatMap(z => z.status === 'fulfilled' && z.value.x.text ? [z.value] : []); if (!ok.length) throw (res.find(z => z.status === 'rejected') as PromiseRejectedResult | undefined)?.reason ?? new Error('Aucune réponse rédigée. Réessaie.')
      ok.forEach(({ r, x }) => { refOf(r); writeInPage(keyOf(r), x.text, one) }); const miss = todo.length - ok.length
      say(one ? ok[0].x.tip || 'La réponse est prête.' : `${ok.length} réponses prêtes, à relire puis envoyer une par une.${miss ? ` ${miss} non rédigée${miss > 1 ? 's' : ''}.` : ''}`, [...ok.map(({ r, x }) => card(r, x.text)), ...ok.flatMap(({ x }) => x.acts.map((a): Act => ({ type: 'task', title: a.title, detail: '', project: '', date: a.date ?? '' })))], ok.map(({ r }) => `Mail de ${r.from}`)); return true
    } catch (x) { setErr((x as Error).message); setQ(c); return true } finally { setBusy(false); setWait(''); setDoing('') }
  }
  async function send(e?: FormEvent, text = q) {
    e?.preventDefault(); const c = text.trim(); if (!c || busy) return
    if (full) return setErr('Le budget mensuel de cet agent est atteint. Augmente-le dans ses réglages.')
    if (brain && !demo && !eng.open) { setQ(c); return setAsk(true) }
    setErr(''); setQ(''); const at = new Date().toISOString(), id = chat?.id ?? newId(), old = chat?.turns ?? [], quick = attach ? null : reply(c, data, now, p?.id), found: Found[] = p ? lookup(p, data, c) : lookupAll(data, c).slice(0, 8), me: Turn = { role: 'user', content: c, at }
    const put = (turns: Turn[]) => { save('chats', { id, agentId: ag.id, title: chat?.title ?? c.slice(0, 80), turns: turns.slice(-60), updatedAt: new Date().toISOString(), createdAt: chat?.createdAt ?? at }); setSel(id) }
    const wish = mailWish(c, { open: !!mailOn, draft: !!mailOn && DRAFTS.has(keyOf(mailOn.r)) }); if (wish && !attach && mayWrite(ag, 'mail') && (mailOn || vault && !demo && data.secrets.some(s => s.type === 'mail'))) { if (await answerMail(c, wish, [...old, me], put)) return }
    const links = quick?.links.length ? quick.links : found.map(x => ({ title: x.title, page: p ? `projet/${p.id}/${x.page}` : x.page }))
    // Sans IA reliée, l'expert cherche quand même dans le dossier et montre ce qu'il trouve
    if (!brain && !demo && !quick && urlsIn(c).length) { setWait(c); setBusy(true); try { const x = await readPage(urlsIn(c)[0]), tabs = pageTabs(x).filter(t => t.name !== 'Liens'), head = x.products.length ? `\n\n| Nom | Prix | Disponibilité |\n|---|---|---|\n${x.products.slice(0, 15).map(y => `| ${y.name.replace(/\|/g, '/')} | ${y.price ? y.price.toLocaleString('fr-FR') + ' €' : 'non indiqué'} | ${y.stock ?? 'non indiqué'} |`).join('\n')}` : ''; put([...old, me, { role: 'assistant', at: new Date().toISOString(), content: `**${x.title || x.url}**\n\n${x.desc || x.text.replace(/^#+ /gm, '').slice(0, 400)}${head}\n\nJ’ai lu la page. Pour l’analyser ou la comparer, relie une IA.`, acts: tabs.length ? [{ type: 'export', title: `Relevé ${new URL(x.url).hostname} ${now}`, detail: tabs.map(t => `## ${t.name}\n\n| ${t.cols.join(' | ')} |\n|${t.cols.map(() => '---|').join('')}\n${t.rows.slice(0, 300).map(r => `| ${r.map(v => String(v ?? '').replace(/[|\n]/g, ' ')).join(' | ')} |`).join('\n')}`).join('\n\n'), project: '', date: '', set: 'format=excel; contenu=texte' }] : undefined, found: found.length ? links : undefined }]) } catch (x) { setErr((x as Error).message); setQ(c) } finally { setBusy(false); setWait('') } return }
    // « Ouvre les devis » : la page s'ouvre tout de suite, avec ou sans IA
    if (quick?.open) { put([...old, me, { role: 'assistant', at: new Date().toISOString(), content: quick.text, found: links }]); if (page) go(quick.open); return }
    if (!brain || demo) { put([...old, me, { role: 'assistant', at: new Date().toISOString(), content: quick ? quick.text : found.length ? `Voici ce que contiennent tes dossiers à ce sujet :\n\n${found.slice(0, 5).map(x => `${x.title}${x.text ? `\n${x.text.slice(0, 400)}` : ''}`).join('\n\n')}` : `Je ne trouve rien à ce sujet${p ? ' dans ce dossier' : ''}. Essaie par exemple « prépare ma semaine » ou « qui dois-je relancer ». Pour discuter librement, relie une IA avec le bouton ci-dessus.`, acts: quick?.acts.length ? act(quick.acts, at, !demo && !attach) : undefined, found: links }]); return }
    // Un rendez-vous dit clairement n'a pas besoin d'IA : c'est immédiat et gratuit
    if (quick && !attach && (quick.acts.length === 1 && ['rdv', 'export'].includes(quick.acts[0].type) || /^Relevé /.test(quick.text))) { put([...old, me, { role: 'assistant', at: new Date().toISOString(), content: quick.text, acts: act(quick.acts, at, true), found: links }]); return }
    setWait(c); setBusy(true); const ctl = stop.current = new AbortController()
    try {
      // Une adresse citée est lue, puis jointe comme une information venue de l'extérieur
      const urls = urlsIn(c), web = urls.length ? await Promise.all(urls.map(u => readPage(u).then(x => pageText(x, Math.floor(16_000 / urls.length)), x => `Adresse : ${u}\nPage non lue : ${(x as Error).message}`))) : []
      // Les dossiers sont lus une fois par conversation : la suite est relue depuis le cache, bien moins chère
      let f = frozen.current
      const ctx = fiches(ag, data, c, now, f?.chat === id ? f.named : []), doc = web.length ? { title: `Pages lues : ${urls.join(', ')}`, text: web.join('\n\n----\n\n') } : attach ? { title: attach.title, text: attach.text.slice(0, 24_000) } : f?.chat === id ? f.doc : undefined, sign = now + print(data, ag)
      // Les dossiers sont relus si tu parles d'un autre projet, si tes données ont changé ou si tu ajoutes un document
      if (!f || f.chat !== id || ctx.named.join() !== f.named.join() || sign !== f.sign || attach || web.length || forced.length) {
        const skills = pickSkills(ag, skillsOf(data), c, forced), mem = recall(ag, data.memories, c, ctx.projects, Math.round(ag.budget * .25))
        f = frozen.current = { named: ctx.named, sign, doc, chat: id, system: rules(ag, skills, true), context: dossier(ctx.text, mem, now, doc), ctx, skills, mem: mem.length }
      }
      const turns = shorten([...old, me]), last = turns[turns.length - 1]
      const sums = facts(c, data, now, p?.id)
      const mail = mailOn && !mailOn.sample ? `<mail_ouvert reference="${refOf(mailOn.r)}">\nDe ${inert(mailOn.r.from)}, reçu le ${mailOn.r.at.slice(0, 10)}, objet « ${inert(mailOn.r.subject)} »\n${inert(mailOn.b.text.slice(0, 9000))}\n</mail_ouvert>\n\n` : ''
      last.content = `${mail}${page ? `<page_ouverte>${inert(page)}</page_ouverte>\n\n` : ''}${sums ? `<calcul_yak>\n${inert(sums)}\n</calcul_yak>\n\n` : ''}${found.length ? `<extraits_du_dossier>\n${inert(foundText(found))}\n</extraits_du_dossier>\n\n` : ''}${c}`
      const r = await eng.run({ system: f.system, context: f.context, turns, signal: ctl.signal }, { text: c, skills: f.skills.length, attached: !!attach, pid: p?.id, step: need => setDoing(need.join(', ')) })
      put([...old, me, { role: 'assistant', content: r.answer, at: new Date().toISOString(), acts: r.acts.length ? act(r.acts.map(link), at, !f.doc && !mail && !r.looked.some(x => /^(web|lire|mcp|mails?)\s*:|^https?:/i.test(x))) : undefined, use: r.use, by: r.by.name, ...(r.relay && { relay: r.relay }), found: links.length ? links : undefined, parts: [...f.ctx.parts, ...f.skills.map(s => `Savoir-faire : ${s.name}`), ...(f.mem ? [`Mémoire : ${f.mem} élément${f.mem > 1 ? 's' : ''}`] : []), ...(f.doc ? [`Pièce jointe : ${f.doc.title}`] : []), ...r.looked.map(x => `Recherche : ${x}`)] }])
      if (attach) setAttach(null); setDocName(f.doc?.title ?? '')
      count(r.use); if (r.by.kind === 'own') relay(r.by.own).catch(() => {})
      setForced([])
    } catch (x) { if ((x as { use?: Answer['use'] }).use) count((x as { use: Answer['use'] }).use); setErr((x as Error).message); setQ(c) } finally { setBusy(false); setWait(''); setDoing('') }
  }
  function run(a: Act, ti: number, ai: number) { const log: Undo[] = []; if (doAct(a, p?.id, { log, by: ag.name }) && chat) { if (log.length) UNDO.set(turns[ti - 1].at + ai, log); patch('chats', chat.id, { turns: chat.turns.map((t, i) => i !== ti ? t : { ...t, acts: t.acts!.map((x, k) => k === ai ? { ...x, done: true } : x) }) }) } }
  const back = async (ti: number, ai: number) => { const k = turns[ti - 1].at + ai, l = UNDO.get(k); if (!l || !chat) return; UNDO.delete(k); await undo(l); patch('chats', chat.id, { turns: chat.turns.map((t, i) => i !== ti ? t : { ...t, acts: t.acts!.map((x, k) => k === ai ? { ...x, undone: true } : x) }) }) }
  const runAll = (ti: number) => { if (!chat) return; const ok = new Set(chat.turns[ti].acts!.flatMap((a, k) => !a.done && a.type !== 'mail' && a.type !== 'delete' && doAct(a, p?.id) ? [k] : [])); patch('chats', chat.id, { turns: chat.turns.map((t, i) => i !== ti ? t : { ...t, acts: t.acts!.map((x, k) => ok.has(k) ? { ...x, done: true } : x) }) }) }
  /** Une idée à compléter remplit la case, les autres partent tout de suite */
  const idea = (i: string, b: HTMLElement) => { if (/[: ]$/.test(i)) { setQ(i); (b.closest('.chat')?.querySelector('.ask textarea') as HTMLElement | null)?.focus() } else send(undefined, i) }
  const sentCard = (ti: number, ai: number, text: string) => { if (chat) patch('chats', chat.id, { turns: chat.turns.map((t, i) => i !== ti ? t : { ...t, acts: t.acts!.map((x, k) => k === ai ? { ...x, detail: text, done: true } : x) }) }) }
  const turns = chat?.turns ?? [], lastOf = new Map(turns.flatMap((t, i) => (t.acts ?? []).flatMap((a, k) => a.mail ? [[keyOf(a.mail), `${i}.${k}`] as const] : []))), fresh = () => { setSel(''); setErr(''); setAttach(null); setDocName(''); frozen.current = undefined; setList(false) }
  return <section ref={frame} className={dock ? 'chat dockchat' : Face ? 'card chat fullchat' : 'card chat'}><header>{Face && <span className="sicon"><Face size={20} aria-hidden /></span>}<div className="mhead">{dock ?? <h2>{ag.name}</h2>}<p>{Face && <i className={brain ? 'dot ok' : 'dot'} aria-hidden />}{brain ? `${brain.name}${brain.kind === 'claude' ? `, ${ag.model && ag.model !== 'auto' ? CLAUDE[ag.model]?.name : 'modèle choisi selon la demande'}` : `, ${ag.brain === brain.own.id && ag.model && brain.own.models?.includes(ag.model) ? ag.model : brain.own.model}`}` : demo && Face ? 'Démonstration : répond avec les données, sans IA' : 'Répond avec tes données, sans IA et sans coût'}</p></div>
      <span className="btns">{Face ? <>{chats.length > 0 && <button type="button" className="btn ghost sm" aria-expanded={list} onClick={() => setList(!list)}>{list ? <ArrowLeft size={16} aria-hidden /> : <HistoryI size={16} aria-hidden />}{list ? 'Retour' : `Conversations (${chats.length})`}</button>}{(turns.length > 0 || list) && <button type="button" className="btn ghost sm" onClick={fresh}><MessageSquarePlus size={16} aria-hidden />Nouvelle</button>}</> : <>{chats.length > 0 && <IconBtn icon={HistoryI} label="Conversations" onClick={() => setList(!list)} />}<IconBtn icon={MessageSquarePlus} label="Nouvelle conversation" onClick={fresh} /></>}{onSetup && <IconBtn icon={Settings2} label={'Configurer ' + ag.name} onClick={onSetup} />}</span></header>
    {!brain && !list && !(Face && demo) && <div className="wake"><Plug size={20} aria-hidden /><div className="grow"><b>{demo ? 'Démonstration, sans IA' : 'Aucune IA reliée'}</b><p>{demo ? 'Dans ta version installée, relie DeepSeek ou une autre IA pour parler librement.' : 'Je calcule et j’agis sur tes données, mais je ne peux pas encore discuter ni rédiger.'}</p></div>{!demo && <button className="btn sm" onClick={() => setTie(true)}>Relier {HOME_IA}</button>}</div>}
    {list ? <ul className="mini">{chats.map(c => <li key={c.id}><button className="grow" onClick={() => { setSel(c.id); setList(false); frozen.current = undefined }}>{c.title}<small>{ago(c.updatedAt)}, {c.turns.length} messages</small></button><IconBtn icon={Trash2} danger label={'Supprimer : ' + c.title} onClick={() => remove([['chats', c.id]], 'Conversation supprimée')} /></li>)}</ul> : <>
      <div className="talk" aria-live="polite">{!turns.length && !busy && (Face ? <div className="hello"><span className="sicon"><Face size={26} aria-hidden /></span><h3>Que puis-je faire pour toi ?</h3><p>{p ? `Je cherche dans les tâches, notes, factures, produits et l’historique de ${p.name}, et nulle part ailleurs.` : role}</p>
          <div className="ideas">{ideas.map(i => <button key={i} onClick={e => idea(i, e.currentTarget)}>{i.trim().replace(/ :$/, '')}{/[: ]$/.test(i) && '…'}<ArrowUpRight size={16} aria-hidden /></button>)}</div>
          {hints.length > 0 && <section className="points"><h4>À regarder maintenant</h4><ul>{hints.map(h => <li key={h.key}><button className="grow" onClick={() => send(undefined, `Que dois-je faire pour : ${h.title} ?`)}><b>{h.title}</b><small>{h.why}</small></button><IconBtn icon={addF.has(h) ? Check : ListPlus} label={(addF.has(h) ? 'Déjà dans tes tâches : ' : 'Ajouter aux tâches : ') + h.title} onClick={() => { if (!addF.has(h)) addF.add(h) }} /></li>)}</ul></section>}</div>
          : <Empty>{p ? `Pose une question sur ${p.name}. L’expert cherche dans les tâches, notes, factures, produits, commits et l’historique de ce dossier, et de lui seul.` : 'Pose une question sur tes projets : argent, factures, tâches, ventes, stocks, sites, code, réseaux. Tu obtiens une réponse, d’où elle vient et quoi faire.'}</Empty>)}
        {turns.map((t, i) => t.role === 'user' ? <p key={i} className="me">{t.content}</p> : <div key={i} className="ai"><Rich text={t.content} />
          {(t.acts?.filter(a => !a.done && a.type !== 'mail' && a.type !== 'delete').length ?? 0) > 1 && <button className="btn ghost sm allacts" onClick={() => runAll(i)}>Tout valider ({t.acts!.filter(a => !a.done && a.type !== 'mail' && a.type !== 'delete').length})</button>}{t.acts?.map((a, k) => a.type === 'mail' ? <MailCard key={k} a={a} last={!a.mail || lastOf.get(keyOf(a.mail)) === `${i}.${k}`} onDone={x => sentCard(i, k, x)} /> : <ActCard key={k} a={a} onRun={() => run(a, i, k)} onUndo={!a.undone && UNDO.has(turns[i - 1]?.at + k) ? () => back(i, k) : undefined} />)}
          {!!t.found?.length && <div className="found"><Search size={15} aria-hidden /><span className="sr">Ouvrir : </span>{[...new Map(t.found.map(f => [f.title, f])).values()].slice(0, 6).map(f => <button key={f.title} className="chip sm" onClick={() => go(f.page.includes('/') || !p ? f.page : `projet/${p.id}/${f.page}`)}>{f.title.length > 44 ? f.title.slice(0, 43) + '…' : f.title}</button>)}</div>}
          {t.relay && <p className="relay" role="note">{t.by} a répondu en secours. {t.relay}</p>}
          <div className="foot3"><button className="link" onClick={() => copy(t.content, 'Réponse')}><Copy size={15} aria-hidden />Copier</button>{t.use && <details><summary>{nb(t.use.input + t.use.output)} jetons{t.use.cost !== null && `, ${money(t.use.cost)}`}</summary><p>{t.by && !CLAUDE[t.use.model] ? `${t.by}, ` : ''}{CLAUDE[t.use.model]?.name ?? t.use.model} : {nb(t.use.input)} lus{t.use.cached > 0 && `, dont ${nb(t.use.cached)} depuis le cache`}, {nb(t.use.output)} écrits.{t.parts?.length ? ` Joint : ${t.parts.join(', ')}.` : ''}</p></details>}</div></div>)}
        {busy && <><p className="me">{wait}</p><p className="quiet typing"><i /><i /><i /><span>{doing ? `${/^(web|lire|https?)/i.test(doing) ? `${ag.name} lit Internet` : `${ag.name} cherche`} : ${doing.replace(/(^|, )(web|lire)\s*:\s*/gi, '$1').slice(0, 120)}` : `${ag.name} lit ${p ? 'le dossier' : 'tes dossiers'}`}</span></p></>}<div ref={end} /></div>
      {!Face && !turns.length && !busy && hints.length > 0 && <div className="hints"><h3>Mes suggestions</h3>{hints.map(h => <div className="act" key={h.key}><Lightbulb size={18} aria-hidden /><span className="grow"><b>{h.title}</b><small>{h.why}</small></span><button className="btn ghost sm" disabled={addF.has(h)} onClick={() => addF.add(h)}>{addF.has(h) ? 'Dans tes tâches' : 'Ajouter en tâche'}</button><button className="btn ghost sm" onClick={() => send(undefined, `Que dois-je faire pour : ${h.title} ?`)}>M’expliquer</button></div>)}</div>}
      {!Face && !turns.length && !busy && <div className="chips">{ideas.map(i => <button className="chip" key={i} onClick={e => idea(i, e.currentTarget)}>{i.trim().replace(/ :$/, '')}{/[: ]$/.test(i) && '…'}</button>)}</div>}</>}
    {mailOn && !list && <div className="mailon"><MailI size={16} aria-hidden /><span className="grow"><b>{mailOn.r.from}</b><small>{mailOn.r.subject}</small></span>{DRAFTS.has(keyOf(mailOn.r)) ? <><button className="chip sm" disabled={busy} onClick={() => send(undefined, 'Plus court')}>Plus court</button><button className="chip sm" disabled={busy} onClick={() => send(undefined, 'Plus chaleureux')}>Plus chaleureux</button></> : <><button className="chip sm" disabled={busy} onClick={() => send(undefined, 'Rédige la réponse')}>Répondre</button><button className="chip sm" disabled={busy} onClick={() => send(undefined, 'Résume ce mail')}>Résumer</button></>}</div>}
    {err && <p className="err" role="alert">{err}</p>}
    {!attach && docName && <p className="attach"><Paperclip size={16} aria-hidden /><span className="grow">{docName}<small>Dans cette conversation</small></span><IconBtn icon={X} label="Retirer le document de la conversation" onClick={() => { frozen.current = undefined; setDocName('') }} /></p>}
    {attach && <p className="attach"><Paperclip size={16} aria-hidden /><span className="grow">{attach.title}<small>{nb(tokens(attach.text.slice(0, 24_000)))} jetons environ</small></span><IconBtn icon={X} label="Retirer la pièce" onClick={() => setAttach(null)} /></p>}
    <form className="ask" onSubmit={send}><textarea rows={2} aria-label={'Message à ' + ag.name} placeholder={p ? `Demande à l’expert de ${p.name}` : Face ? `Écris à ${ag.name}` : 'Écris ta demande'} value={q} onChange={e => setQ(e.target.value)} onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send() } }} />
      <div className="askbar">{all.length > 0 && brain && <Select className="slim" aria-label="Savoir-faire à utiliser" value={forced[0] ?? ''} onChange={e => setForced(e.target.value ? [e.target.value] : [])}><option value="">Savoir-faire : automatique</option>{all.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</Select>}<label className="switch agir" title="Rendez-vous, tâches, fiches et fichiers sont créés sans clic. Suppressions et mails attendent toujours ton accord."><input type="checkbox" role="switch" checked={auto === 'oui'} onChange={e => setAuto(e.target.checked ? 'oui' : 'non')} />Agir tout de suite</label><span className="quiet grow">{ag.cap ? `${nb(used)} jetons sur ${nb(ag.cap)} ce mois-ci` : Face ? <span className="nophone">Entrée pour envoyer</span> : ''}</span>{busy ? <button type="button" className="btn ghost" onClick={() => stop.current?.abort()}><Square size={15} />Arrêter</button> : <button className="btn" disabled={!q.trim()}><Send size={16} aria-hidden />Envoyer</button>}</div></form>
    {ask && <UnlockModal onClose={() => { if (!vault) setAsk(false) }} />}{tie && <Suspense fallback={null}><ServerForm start={HOME_IA} onClose={() => setTie(false)} /></Suspense>}</section>
}
