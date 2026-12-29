import { aiKey, hasKey, useAccounts } from './wallet'
import { useApp } from './ctx'
import { useMcp } from './mcp'
import { toolCall, toolText } from './lib/mcp'
import { CX } from './connect'
import { askClaude, askServer, autoModel, CLAUDE, direct, dossier, mayWrite, rules, type Answer, type Ask, type Wire } from './lib/ai'
import { chainOf, rescue, think, type Link } from './lib/engine'
import { isDown, mark } from './pulse'
import { fiches, foundText, lookup, lookupAll, pickSkills, recall } from './lib/context'
import { skillsOf } from './lib/presets'
import { facts } from './lib/answer'
import { inert } from './lib/clean'
import { local, localToken } from './lib/local'
import { hostOf, today } from './lib/logic'
import { bodyOf, refOf, REFS, searchBoxes, useMailbox } from './mailbox'
import { MAIL_RULES } from './lib/mailask'
import { mailContext, sortMail, threadText } from './lib/triage'
import { pageText, readPage, searchWeb, urlsIn, webOn, WEB_RULES } from './lib/web'
import { redact } from './lib/clean'
import { hitsOf } from './lib/post'
import type { Agent, AiServer } from './types'

const bridge: Wire = (url, { key, body, signal }) => local('ia', { url, key, body }, undefined, signal)
export const wireOf = (s: Pick<AiServer, 'via'>) => s.via ? bridge : direct
/** Appelle l'IA de l'agent. Si elle ne répond pas, la suivante prend le relais ; s'il manque une information, YAK la cherche. */
export function useEngine(ag: Agent) {
  const { own: data, vault, patch } = useApp(), mcp = useMcp(), mb = useMailbox(), chain = chainOf(ag, data.ai, data.secrets.some(s => s.id === CX.claude)), keyOf = (l: Link) => l.kind === 'claude' ? CX.claude : 'cx-ai-' + l.id
  return { chain, open: !chain[0] || hasKey(data, vault, keyOf(chain[0])), async run(q: Ask, o: { text: string; skills: number; attached: boolean; bare?: boolean; strong?: boolean; pid?: string; step?(need: string[]): void }) {
    const use = chain.filter(l => hasKey(data, vault, keyOf(l))), sites = new Set([...data.projects.filter(p => !ag.projects?.length || ag.projects.includes(p.id)).flatMap(p => [hostOf(p.url), ...(p.links ?? []).map(x => hostOf(x.url))]), ...q.turns.filter(t => t.role === 'user').flatMap(t => urlsIn(t.content)).map(hostOf)].filter(Boolean)), seen = o.pid ? data : ag.projects?.length ? { ...data, projects: data.projects.filter(p => ag.projects!.includes(p.id)) } : data, p = data.projects.find(x => x.id === o.pid)
    // Adresses que l'agent a le droit d'ouvrir : celles que tu cites, celles d'une recherche, et leurs liens internes
    const found = new Set(q.turns.filter(t => t.role === 'user').flatMap(t => urlsIn(t.content)))
    /** Une recherche porte sur les fiches, les calculs, ou une page d'un site connu. Une adresse inconnue n'est jamais ouverte. */
    const look = async (need: string[]) => (await Promise.all(need.map(async n => { const want = n.match(/^web\s*:\s*(.+)$/i)?.[1]; if (want) { if (!webOn()) return `## ${n}\nLa recherche sur Internet est coupée dans Connexions.`; const r = await searchWeb(redact(want)).catch(e => `Recherche impossible : ${(e as Error).message}`); hitsOf(r).forEach(x => found.add(x.url)); return `## Résultats Internet pour « ${want} », lus le ${today()}\n${inert(r.slice(0, 7000))}` } const asked = n.match(/^mails?\s*:\s*(.+)$/i)?.[1]?.trim(); if (asked) return mails(asked); const tool = toolCall(n); if (tool) return `## ${tool.key}, ${tool.name}\n${mcp.linked.some(s => s.key === tool.key && !s.off) ? inert(await mcp.call(tool.key, tool.name, tool.args).then(t => t.slice(0, 6000), e => `Lecture impossible : ${(e as Error).message}`)) : 'Service non relié.'}`; const u = n.match(/^(?:lire\s*:\s*)?(https?:\/\/\S+)$/i)?.[1] ?? ''; if (u) return found.has(u) || sites.has(hostOf(u)) && !new URL(u).search ? `## ${u}, page lue le ${today()}\n${await readPage(u).then(x => { x.links.slice(0, 60).forEach(l => { if (hostOf(l.url) === hostOf(u)) found.add(l.url) }); return pageText(x, 9000) }, e => `Page non lue : ${(e as Error).message}`)}` : `## ${u}\nAdresse refusée : ni dans tes projets, ni dans ta demande, ni dans une recherche. Fais d’abord une recherche web.`; const calc = facts(n, seen, today(), o.pid), l = p ? lookup(p, seen, n, 10) : lookupAll(seen, n).slice(0, 12); return `## ${n}\n${[calc, l.length ? foundText(l) : ''].filter(Boolean).join('\n\n') || 'Rien trouvé dans YAK.'}` }))).join('\n\n')
    /** Boîtes mail : liste avec références courtes, ou message entier avec ses échanges passés */
    const mails = async (x: string): Promise<string> => { const boxes = data.secrets.filter(s => s.type === 'mail'); if (!vault || !boxes.length) return '## Mails\nAucune boîte mail ouverte.'
      try { const row = REFS.get(x.toLowerCase()), box = row && boxes.find(b => b.id === row.box); if (row && box) { const b = await bodyOf(mb, row, box), past = await mb.call(box, { op: 'thread', who: row.mail }).then(r => r.thread ?? [], () => []); return `## Mail ${x}, de ${row.from}, reçu le ${row.at.slice(0, 10)}, objet « ${inert(row.subject)} »\n${inert(b.text.slice(0, 9000))}${past.length > 1 ? `\n\nÉchanges passés :\n${inert(threadText(past).slice(0, 6000))}` : ''}` }
        const wait = /trait|non lus|attente|recents?|récents?|derniers?/i.test(x), l = await searchBoxes(mb, wait ? boxes : boxes, wait ? undefined : x), ctx = mailContext(data), keep = wait ? l.filter(r => !r.answered && !r.bulk && sortMail(r, ctx).rank === 'top') : l; return `## Mails, ${x}\n${keep.slice(0, 15).map(r => `- ${refOf(r)} : ${inert(r.from)}, « ${inert(r.subject)} », ${r.at.slice(0, 10)}${r.seen ? '' : ', non lu'}${r.answered ? ', déjà répondu' : ''}`).join('\n') || 'Aucun message trouvé.'}` } catch (e) { return `## Mails\nLecture impossible : ${(e as Error).message}` } }
    const call = (q1: Ask) => rescue(use, async (l, last) => {
      const key = await aiKey(data, vault, keyOf(l)); if (l.kind === 'claude') return askClaude(key!, !ag.model || ag.model === 'auto' || !CLAUDE[ag.model] ? o.strong ? 'claude-sonnet-5-6' : o.bare ? 'claude-haiku-5-5' : autoModel(o.text, o.skills, o.attached) : ag.model, q1)
      const s = l.own; return askServer(s, key, ag.brain === s.id && ag.model && s.models?.includes(ag.model) ? ag.model : s.model, { ...q1, ...(!last && { wait: 150_000 }) }, wireOf(s), json => patch('ai', s.id, { json }))
    }, { signal: q.signal, down: isDown, seen: (l, why) => { if (l.kind === 'own') mark(l.id, why ? { state: /Clé refusée/.test(why) ? 'cle' : 'panne', why, real: true } : { state: 'ok' }) } })
    let by: Awaited<ReturnType<typeof call>> | undefined; const one = async (x: Ask) => { by = await call(x); return by.r }, r = o.bare ? { ...await one(q), looked: [] as string[] } : await think(vault ? { ...q, system: q.system + (webOn() && localToken() ? WEB_RULES : '') + toolText(mcp.linked) + (localToken() && data.secrets.some(s => s.type === 'mail') ? MAIL_RULES : '') } : webOn() && localToken() ? { ...q, system: q.system + WEB_RULES } : q, one, look, o.step)
    return { ...r, acts: r.acts.filter(a => mayWrite(ag, a.type)), by: by!.link, relay: by!.skipped.map(s => `${s.name} : ${s.why}`).join(' ') }
  } }
}
/** Une seule question, sans conversation : utilisé là où l'agent aide sur place (mail) */
export function useAsk(ag: Agent) {
  const { own: data, save } = useApp(), eng = useEngine(ag), brain = eng.chain[0] ?? null, relay = useAccounts(), now = today(), month = now.slice(0, 7), usage = data.usage.find(u => u.id === `${month}-${ag.id}`)
  return { brain, async ask(q: string, opt: { attach?: { title: string; text: string }; bare?: boolean; /** texte long et exigeant */ strong?: boolean; /** texte qui sert à choisir les fiches utiles */ about?: string; pid?: string } = {}): Promise<Answer> {
    if (!brain) throw new Error('Relie d’abord une IA dans Outils, Intelligence IA.')
    if (ag.cap && (usage?.input ?? 0) + (usage?.output ?? 0) >= ag.cap) throw new Error('Le budget mensuel de cet agent est atteint.')
    if (!eng.open) throw new Error('Ouvre d’abord le coffre')
    const about = `${q}\n${opt.about ?? ''}`, p = data.projects.find(x => x.id === opt.pid), skills = opt.bare ? [] : pickSkills(ag, skillsOf(data), about, []), ctx = opt.bare ? { text: '', projects: [] as string[] } : fiches(ag, data, opt.about ?? q, now), mem = opt.bare ? [] : recall(ag, data.memories, about, ctx.projects, Math.round(ag.budget * .25)), near = p && opt.about ? lookup(p, data, opt.about, 6, 900) : []
    const r = await eng.run({ system: rules(ag, skills, !opt.bare), context: dossier(ctx.text, mem, now, opt.attach), turns: [{ role: 'user', content: near.length ? `<extraits_du_dossier>\n${inert(foundText(near))}\n</extraits_du_dossier>\n\n${q}` : q }] }, { text: q, skills: skills.length, attached: !!opt.attach, bare: opt.bare, strong: opt.strong, pid: opt.pid })
    save('usage', { id: `${month}-${ag.id}`, month, agentId: ag.id, calls: (usage?.calls ?? 0) + 1, input: (usage?.input ?? 0) + r.use.input, cached: (usage?.cached ?? 0) + r.use.cached, output: (usage?.output ?? 0) + r.use.output, cost: (usage?.cost ?? 0) + (r.use.cost ?? 0) }); if (r.by.kind === 'own') relay(r.by.own).catch(() => {})
    return r
  } }
}
