import { useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import { Bot, Activity, Brain, Cloud, Cpu, CreditCard, Globe, KeyRound, Laptop, Mail, Plug, RefreshCw, Sparkle } from 'lucide-react'
import { useApp } from './ctx'
import { Modal } from './ui'
import { CX } from './connect'
import { aiKey, hasKey } from './wallet'
import { direct, listModels, askServer } from './lib/ai'
import { aiOrder } from './lib/engine'
import { local, localToken } from './lib/local'
import { isDeepSeek } from './lib/aicost'
import { linkedMcp } from './lib/mcp'
import { agentsOf, skillsOf } from './lib/presets'
import { chainOf } from './lib/engine'
import { searchWeb } from './lib/web'
import { useMailbox } from './mailbox'
import type { AiServer } from './types'

export type State = 'ok' | 'ferme' | 'cle' | 'panne' | 'absent' | 'test'
export type Beat = { state: State; at: number; ms?: number; why?: string; /** panne vue pendant une vraie demande */ real?: boolean }
let beats: Record<string, Beat> = {}; const subs = new Set<() => void>()
export const mark = (id: string, b: Omit<Beat, 'at'>) => { beats = { ...beats, [id]: { ...b, at: Date.now() } }; subs.forEach(f => f()) }
export const useBeats = () => useSyncExternalStore(f => { subs.add(f); return () => subs.delete(f) }, () => beats)
/** En panne depuis moins de deux minutes : le relais passe devant */
export const isDown = (id: string) => { const b = beats[id]; return !!b && (b.state === 'panne' || b.state === 'cle') && Date.now() - b.at < 120_000 }
const wire = (s: AiServer) => s.via ? ((url, { key, body, signal }) => local('ia', { url, key, body }, undefined, signal)) as typeof direct : direct
const env = import.meta.env, EVERY = 90_000

/** Teste chaque liaison. Coffre fermé, on sait quand même si le serveur est debout : il répond « clé demandée ». */
function usePulse() {
  const { data, vault, demo, online } = useApp(), sig = data.ai.map(s => s.id + s.url + s.via).join() + !!vault + online
  const run = async (force = false) => {
    if (demo) return
    const one = async (id: string, f: () => Promise<Omit<Beat, 'at'>>) => { const old = beats[id]; if (!force && old && Date.now() - old.at < (old.real ? 120_000 : 20_000)) return; const t = performance.now(); try { const b = await f(); mark(id, { ms: Math.round(performance.now() - t), ...b }) } catch (e) { mark(id, { state: /Clé refusée/.test((e as Error).message) ? 'cle' : 'panne', why: (e as Error).message }) } }
    if (!navigator.onLine) { ['base', ...data.ai.map(s => s.id)].forEach(id => mark(id, { state: 'panne', why: 'Pas de connexion à Internet' })) }
    else await Promise.all([
      ...data.ai.map(s => one(s.id, async () => {
        const id = 'cx-ai-' + s.id, need = data.secrets.some(x => x.id === id), open = need && hasKey(data, vault, id)
        if (need && !open) { const r = await wire(s)(s.url + '/models', { method: 'GET', signal: AbortSignal.timeout(12_000) }).catch(() => { throw new Error('Le serveur ne répond pas') }); if (r.status >= 500) throw new Error(`Le serveur répond ${r.status}`); return { state: 'ferme' as const } }
        await listModels(s.url, need ? await aiKey(data, vault, id) : undefined, wire(s)); return { state: 'ok' as const }
      })),
      ...(env.VITE_SUPABASE_URL ? [one('base', async () => { const r = await fetch(env.VITE_SUPABASE_URL + '/auth/v1/health', { headers: { apikey: env.VITE_SUPABASE_KEY }, cache: 'no-store', signal: AbortSignal.timeout(12_000) }).catch(() => { throw new Error('La base ne répond pas') }); if (!r.ok) throw new Error(`La base répond ${r.status}`); return { state: 'ok' as const } })] : []),
      ...(localToken() ? [one('lanceur', async () => { await local('ping', {}); return { state: 'ok' as const } })] : [])])
  }
  useEffect(() => { if (demo) return; run(true); const t = setInterval(() => { if (document.visibilityState === 'visible') run() }, EVERY), f = () => { if (document.visibilityState === 'visible') run() }; document.addEventListener('visibilitychange', f); return () => { clearInterval(t); document.removeEventListener('visibilitychange', f) } }, [sig])
  return run
}
const TONE: Record<State, 'on' | 'mid' | 'off' | 'wait'> = { ok: 'on', ferme: 'mid', cle: 'off', panne: 'off', absent: 'off', test: 'wait' }
const SAY: Record<State, string> = { ok: 'Connecté', ferme: 'Serveur en marche, ouvre le coffre pour l’utiliser', cle: 'Clé refusée', panne: 'Ne répond pas', absent: 'Pas encore relié', test: 'Test en cours' }
type Row = { id: string; name: string; what: string; b: Beat; ai?: AiServer; icon: typeof Cpu; go?: string; act?: string }

/** Titre honnête : « a pris le relais » seulement si une IA reliée, placée devant, est vraiment en panne */
export function headOf(l: { name: string; state: State }[]) { const i = l.findIndex(r => r.state === 'ok'), out = l.slice(0, Math.max(0, i)).filter(r => r.state === 'panne' || r.state === 'cle'); return out.length ? `${out[0].name} ne répond pas, ${l[i].name} a pris le relais` : 'Tout est connecté' }
type Link = { id: string; name: string; what: string; tone: 'on' | 'mid' | 'off' | 'wait'; say: string; why?: string; icon: typeof Cpu; go?: string; act?: string }
/** Ce que l'intelligence de YAK peut vraiment utiliser, essayé pour de bon avec « Tout tester » */
function useLinks(open: boolean) {
  const { data, vault, demo } = useApp(), [t, setT] = useState<Record<string, { ok: boolean; say: string }>>({}), [busy, setBusy] = useState(false), here = !!localToken(), boxes = data.secrets.filter(s => s.type === 'mail'), m = useMailbox(), tools = linkedMcp(data), skills = skillsOf(data).filter(s => !s.off), agents = agentsOf(data), lone = agents.filter(a => !chainOf(a, data.ai, data.secrets.some(s => s.id === CX.claude)).length).length, shops = data.sync.filter(s => s.id.startsWith('st-')).length, stripe = shops > 0
  const get = (id: string, on: string): Pick<Link, 'tone' | 'say' | 'why'> => { const r = t[id]; return r ? r.ok ? { tone: 'on', say: r.say } : { tone: 'off', say: 'Ne répond pas', why: r.say } : { tone: 'on', say: on } }
  const closed = { tone: 'mid' as const, say: 'Coffre fermé' }, rows: Link[] = !open ? [] : [
    { id: 'coffre', name: 'Accès et clés', what: 'Mots de passe et clés, chiffrés', icon: KeyRound, ...(vault ? { tone: 'on' as const, say: 'Ouvert' } : closed), go: 'coffre', act: 'Voir' },
    { id: 'web', name: 'Recherche Internet', what: 'Les agents lisent le web pour une réponse à jour', icon: Globe, ...(here ? get('web', 'Prêt') : { tone: 'off' as const, say: 'Lanceur absent' }) },
    { id: 'mail', name: 'Boîtes mail', what: boxes.length ? `${boxes.length} boîte${boxes.length > 1 ? 's' : ''}` : 'Lire, trier et répondre depuis YAK', icon: Mail, ...(!boxes.length ? { tone: 'wait' as const, say: 'Aucune' } : !vault ? closed : get('mail', 'Reliées')), go: 'mail', act: boxes.length ? 'Voir' : 'Ajouter' },
    { id: 'stripe', name: 'Stripe', what: 'Ventes et virements réels dans Argent', icon: CreditCard, ...(stripe ? { tone: 'on' as const, say: `${shops} projet${shops > 1 ? 's' : ''}` } : { tone: 'wait' as const, say: 'Pas relié' }), go: stripe ? 'argent' : 'connexions', act: stripe ? 'Voir' : 'Relier' },
    { id: 'mcp', name: 'Services des agents', what: tools.length ? tools.map(x => x.name).join(', ') : 'Notion, Canva et d’autres, quand tu en as besoin', icon: Plug, tone: tools.length ? 'on' : 'wait', say: tools.length ? `${tools.length} relié${tools.length > 1 ? 's' : ''}` : 'Facultatif', go: 'connexions', act: 'Voir' },
    { id: 'agents', name: 'Agents', what: lone ? `${lone} sans IA : ils répondent avec tes données seulement` : 'Tous ont une IA et peuvent agir', icon: Bot, tone: lone ? 'mid' : 'on', say: String(agents.length), go: 'agents', act: 'Voir' },
    { id: 'skills', name: 'Savoir-faire', what: 'Choisis tout seuls selon ta demande', icon: Sparkle, tone: skills.length ? 'on' : 'mid', say: `${skills.length} actifs`, go: 'agents/savoir', act: 'Voir' },
    { id: 'memoire', name: 'Mémoire', what: 'Règles et préférences lues avant de répondre', icon: Brain, tone: 'on', say: `${data.memories.length} souvenir${data.memories.length > 1 ? 's' : ''}`, go: 'agents/memoire', act: 'Voir' }]
  const test = async () => { if (demo) return; setBusy(true); const put = (id: string, ok: boolean, say: string) => setT(o => ({ ...o, [id]: { ok, say } })); await Promise.all([
    here && searchWeb('météo Paris').then(x => put('web', !!x.trim(), x.trim() ? 'Testé, ça marche' : 'Réponse vide'), e => put('web', false, (e as Error).message)),
    here && vault && boxes.length > 0 && (async () => { const bad: string[] = []; for (const s of boxes) try { await m.call(s, { op: 'folders' }) } catch (e) { bad.push(`${s.handle || s.label} : ${(e as Error).message}`) } put('mail', !bad.length, bad.length ? bad.join('. ') : 'Testées, ça marche') })()]); setBusy(false) }
  return { rows, test, busy }
}

/** Le voyant de l'en-tête : vert, tout est relié ; rouge, une liaison ne marche pas. Un clic donne le détail. */
export function Pulse({ onUnlock }: { onUnlock(): void }) {
  const { data, demo, go, online, waiting, toast, vault } = useApp(), run = usePulse(), b = useBeats(), [open, setOpen] = useState(false), [busy, setBusy] = useState(''), home = String(env.VITE_IA_NOM || ''), none = (state: State = 'test'): Beat => ({ state, at: 0 })
  const ais = useMemo<Row[]>(() => {
    const l = aiOrder(data.ai), rows: Row[] = l.map((s, i) => ({ id: s.id, name: s.name, what: `${i ? s.solo ? 'Au choix' : 'Secours' : 'IA principale'}, ${s.model}`, b: b[s.id] ?? none(), ai: s, icon: Cpu }))
    if (home && !l.some(s => s.name === home || s.url.replace(/\/v1$/, '') === String(env.VITE_IA_URL).replace(/\/v1\/?$/, ''))) rows.unshift({ id: 'perso', name: home, what: 'Facultatif : ton propre serveur d’IA', b: none('absent'), icon: Cpu, go: 'ia', act: 'Relier' })
    if (!l.some(isDeepSeek)) rows.push({ id: 'deepseek', name: 'DeepSeek', what: l.length ? 'Facultatif : un secours si ton IA s’arrête' : 'Donne son intelligence à YAK', b: none('absent'), icon: Cpu, go: 'ia', act: 'Relier' })
    if (data.secrets.some(s => s.id === CX.claude)) rows.push({ id: 'claude', name: 'Claude', what: 'Au choix dans chaque agent', b: { state: hasKey(data, vault, CX.claude) ? 'ok' : 'ferme', at: Date.now() }, icon: Bot })
    return rows
  }, [data.ai, data.secrets, b, vault])
  const infra: Row[] = [...(env.VITE_SUPABASE_URL ? [{ id: 'base', name: 'Base de données', what: waiting ? `Supabase, ${waiting} changement${waiting > 1 ? 's' : ''} à envoyer` : 'Supabase, tout est enregistré', b: online ? b.base ?? none() : { ...none('panne'), why: 'Pas de connexion à Internet' }, icon: Cloud }] : []), ...(env.DEV ? [{ id: 'lanceur', name: 'Lanceur', what: 'Mails, projets et tests de sites sur cet ordinateur', b: localToken() ? b.lanceur ?? none() : none('absent'), icon: Laptop, go: 'connexions', act: 'Relier' }] : [])]
  const linked = ais.filter(r => r.ai || r.id === 'claude'), main = linked.length ? linked.filter((r, i) => !i || TONE[r.b.state] === 'off').slice(0, 2) : ais.slice(0, 1), rows = [...ais, ...infra], extra = useLinks(open), bad = infra.find(r => r.id === 'base' && TONE[r.b.state] === 'off'), anyAi = ais.some(r => r.b.state === 'ok'), lock = ais.some(r => r.b.state === 'ferme')
  const tone = demo ? 'wait' : bad ? 'off' : anyAi ? 'on' : lock ? 'mid' : ais.some(r => r.b.state === 'test') ? 'wait' : 'off', head = demo ? 'Démonstration, rien n’est relié' : bad ? 'La base ne répond pas' : anyAi ? headOf(ais.filter(r => r.ai).map(r => ({ name: r.name, state: r.b.state }))) : lock ? 'Serveurs en marche, coffre fermé' : tone === 'wait' ? 'Test des liaisons' : 'Aucune IA connectée'
  const ask = async (r: Row) => { if (!r.ai) return; setBusy(r.id); const t = performance.now(); try { if (!hasKey(data, vault, 'cx-ai-' + r.id)) { setOpen(false); return onUnlock() } const a = await askServer(r.ai, await aiKey(data, vault, 'cx-ai-' + r.id), r.ai.model, { system: 'Réponds par un objet JSON {"answer": "Prêt", "actions": [], "need": []}.', context: '', turns: [{ role: 'user', content: 'Es-tu prêt ?' }], max: 1500, wait: 90_000 }, wire(r.ai)); const ms = Math.round(performance.now() - t); mark(r.id, { state: 'ok', ms }); toast(`${r.name} répond en ${(ms / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s${a.answer ? '' : ', sans texte'}`) } catch (e) { mark(r.id, { state: /Clé refusée/.test((e as Error).message) ? 'cle' : 'panne', why: (e as Error).message, real: true }); toast(`${r.name} : ${(e as Error).message}`, true) } finally { setBusy('') } }
  return <><button className={`pulse ${tone}`} aria-label={`État des connexions : ${head}`} title={head} onClick={() => { setOpen(true); run(true) }}>{(demo ? [] : main).map(r => <span key={r.id} className={'pl ' + TONE[r.b.state]}><i aria-hidden /><span>{r.name}{r.b.state === 'absent' && ' à relier'}</span><span className="sr">{SAY[r.b.state]}</span></span>)}{bad && <span className="pl off"><i aria-hidden /><span>Base</span></span>}{demo && <span className="pl wait"><i aria-hidden /><span>Démonstration</span></span>}</button>
    {open && <Modal wide icon={Activity} title={head} sub="État réel de tes connexions" onClose={() => setOpen(false)}><div className="body impbox"><ul className="mini setupl">{rows.map(r => { const I = r.icon; return <li key={r.id}><span className="sicon"><I size={18} aria-hidden /></span><span className="grow"><b>{r.name}</b><small>{r.what}</small>{r.b.why && TONE[r.b.state] === 'off' && <small className="err">{r.b.why}</small>}</span><span className={'pl ' + (demo || r.b.state === 'absent' && anyAi && r.act === 'Relier' && r.id !== 'lanceur' ? 'wait' : TONE[r.b.state])}><i aria-hidden /><span>{demo ? 'Démonstration' : r.b.state === 'absent' && anyAi && r.id !== 'lanceur' ? 'Facultatif' : r.b.state === 'ferme' ? 'En marche' : SAY[r.b.state]}{r.b.ms && r.b.state === 'ok' ? `, ${r.b.ms.toLocaleString('fr-FR')} ms` : ''}</span></span>{r.b.state === 'absent' || r.b.state === 'cle' ? <button className="btn sm" onClick={() => { setOpen(false); go(r.go ?? 'ia') }}>{r.b.state === 'cle' ? 'Changer la clé' : r.act}</button> : r.ai && !demo && <button className="btn ghost sm" disabled={!!busy} onClick={() => ask(r)}>{busy === r.id ? 'Essai…' : 'Essayer'}</button>}</li> })}</ul>
      <h3 className="fgroup">Ce que YAK sait utiliser</h3><ul className="mini setupl">{extra.rows.map(r => <li key={r.id}><span className="sicon"><r.icon size={18} aria-hidden /></span><span className="grow"><b>{r.name}</b><small>{r.what}</small>{r.why && <small className="err">{r.why}</small>}</span><span className={'pl ' + r.tone}><i aria-hidden /><span>{r.say}</span></span>{r.go && <button className={r.tone === 'on' ? 'btn ghost sm' : 'btn sm'} onClick={() => { setOpen(false); go(r.go!) }}>{r.act}</button>}</li>)}</ul>
      <p className="quiet">{lock && !vault ? 'Les serveurs répondent, mais tes clés sont dans le coffre. ' : ''}Si l’IA principale ne répond pas, la suivante prend le relais toute seule, et la réponse te le dit.</p><footer>{lock && !vault && !demo && <button className="btn" onClick={() => { setOpen(false); onUnlock() }}>Ouvrir le coffre</button>}<button className="btn ghost" onClick={() => { setOpen(false); go('ia') }}>Régler les IA</button><button className="btn ghost" disabled={demo || extra.busy} aria-busy={extra.busy} onClick={() => { void run(true); void extra.test() }}><RefreshCw size={16} />{extra.busy ? 'Test…' : 'Tout tester'}</button></footer></div></Modal>}</>
}
