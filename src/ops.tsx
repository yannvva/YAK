import { LANCER } from './lib/poste'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { useBases } from './bases'
import { RefreshCw, X } from 'lucide-react'
import { newId, useApp } from './ctx'
import { useGithub, useMeasure0 } from './connect'
import { useStripe } from './bits'
import { useHub } from './hub'
import { useFans } from './fans'
import { useWords } from './words'
import { local, localToken } from './lib/local'
import { fromSite, type SiteInfo } from './lib/site'
import { changesOf, findCompany } from './lib/company'
import { accountsOf } from './lib/social'
import { OPS, type Op } from './lib/ops'
import { moves, sayView, view, type Move } from './lib/vue'
import { ago, safeUrl, today } from './lib/logic'
import { parseRepo } from './lib/github'
import type { Company, Data, Project } from './types'

export function useReadSite(p: Project) {
  const { data, patch, save, toast, demo } = useApp(), [busy, setBusy] = useState(false)
  return { busy, async run() {
    if (demo) return toast('La lecture marche dans ta version installée, avec le lanceur'); if (!localToken()) return toast('Relie le lanceur local dans Réglages : il lit le site à ta place', true); const url = safeUrl(p.url); if (!url) return
    setBusy(true); try { const i = await local<SiteInfo>('site', { url }), r = fromSite(p, i, data, new Date().toISOString()); patch('projects', p.id, r.part, i.thin ? 'Site lu. Il se construit dans le navigateur : peu de texte est visible' : 'Dossier complété depuis le site'); r.mails.forEach(address => save('mailboxes', { id: newId(), address, projectId: p.id, usage: 'Lue sur le site', createdAt: new Date().toISOString() })) } catch (e) { toast((e as Error).message, true) } finally { setBusy(false) }
  } }
}

/** Une mise à jour à la fois, et tous les boutons savent qu'elle est en cours */
let running = '', subs = new Set<(s: string) => void>(), line: Promise<unknown> = Promise.resolve()
const NEWS = 'yak-nouveau', LAST = 'yak-relu'
export type News = { at: string; l: Move[] }
let news: News | null = (() => { try { return JSON.parse(sessionStorage.getItem(NEWS) ?? 'null') } catch { return null } })()
const newsSubs = new Set<() => void>()
export function setNews(x: News | null) { news = x; try { if (x) sessionStorage.setItem(NEWS, JSON.stringify(x)); else sessionStorage.removeItem(NEWS) } catch { /* gardé pour cette page */ } newsSubs.forEach(f => f()) }
export const useNews = () => useSyncExternalStore(f => { newsSubs.add(f); return () => { newsSubs.delete(f) } }, () => news)
const tell = (s: string) => { running = s; subs.forEach(f => f(s)) }
/** Dernières données vues par l'écran, même si la fenêtre qui a lancé la lecture est fermée */
const LIVE = { current: null as unknown as Data }
/** Tout ce que YAK sait relire ou compléter, pour les boutons, la conversation et l'IA */
export function useOps() {
  const bases = useBases(), { data, own, testSites, demo, vault, patch, save, toast } = useApp(), gh = useGithub(), st = useStripe(), hub = useHub(), words = useWords(), fans = useFans(), speed = useMeasure0(), [step, setStep] = useState(running), now = LIVE; LIVE.current = data
  useEffect(() => { subs.add(setStep); return () => { subs.delete(setStep) } }, [])
  /** Fait l'opération et rend le constat en phrases, erreurs comprises. Deux demandes à la suite se font l'une après l'autre. */
  function run(op: Op, ids?: string[]): Promise<string> { if (demo) return Promise.resolve('La mise à jour marche dans ta version installée.'); const r = line.then(() => work(op, ids)); line = r.catch(() => {}); return r }
  async function work(op: Op, ids?: string[]): Promise<string> {
    tell('Préparation')
    const data = now.current, from = new Map(data.projects.map(p => [p.id, view(p, data, today())])), l = data.projects.filter(p => ids ? ids.includes(p.id) : p.status !== 'pause'), no: string[] = [], on = (x: Op) => op === 'tout' || op === x, each = async (label: string, ps: Project[], f: (p: Project) => Promise<unknown>) => { for (const p of ps) { tell(`${label}, ${p.name}`); try { await f(p) } catch (e) { no.push(`${label} ${p.name} : ${(e as Error).message}`) } } }
    try {
      if (on('site')) { tell('Test des sites'); await testSites(l.filter(p => p.url).map(p => p.id)).catch(e => no.push(`Test des sites : ${(e as Error).message}`)) }
      if (op === 'lire') await each('Lecture du site', l.filter(p => p.url), async p => { if (!localToken()) throw new Error('ouvre YAK avec « ' + LANCER + ' »'); const i = await local<SiteInfo>('site', { url: safeUrl(p.url) }), r = fromSite(p, i, now.current, new Date().toISOString()); patch('projects', p.id, r.part); r.mails.forEach(address => save('mailboxes', { id: newId(), address, projectId: p.id, usage: 'Lue sur le site', createdAt: new Date().toISOString() })) })
      if (on('code')) { const r = l.filter(p => parseRepo(p.repo)); if (gh.locked && r.length) no.push('GitHub : ouvre le coffre'); else await each('GitHub', r, p => gh.sync(p, true)); if (op === 'code' && !r.length) no.push('Aucun dépôt GitHub relié') }
      if (on('ventes')) { const r = l.filter(p => own.secrets.some(s => s.id === 'cx-stripe-' + p.id)); if (!vault && r.length) no.push('Stripe : ouvre le coffre'); else await each('Ventes', r, p => st.sync(p, true)); if (op === 'ventes' && !r.length) no.push('Stripe n’est pas relié à ce projet') }
      if (on('visites')) { if (!own.secrets.some(s => s.id === 'cx-google')) { if (op === 'visites') no.push('Google n’est pas relié') } else if (!vault) no.push('Google : ouvre le coffre'); else { tell('Visites Google'); await hub.run({ google: true, host: true, quiet: true }).catch(e => no.push(`Google : ${(e as Error).message}`)); no.push(...await words.read(l.filter(p => p.url), op === 'visites', tell).catch(e => [`Recherches Google : ${(e as Error).message}`])) } }
      if (op === 'tout' && vault && bases.list.length) { tell('Bases de données'); no.push(...await bases.readAll(ids)) }
      if (on('abonnes')) { const a = l.flatMap(p => accountsOf(now.current, p.id).filter(x => x.item?.state === 'actif')), hand: string[] = []; if (a.length) { tell('Abonnés'); await fans.run(a, (id, x) => { if (x.why) hand.push(a.find(y => y.id === id)?.handle ?? '') }); if (hand.length) no.push(`Abonnés à prendre sur la page du profil : ${hand.filter(Boolean).join(', ')}`) } else if (op === 'abonnes') no.push('Aucun compte social suivi') }
      if (op === 'vitesse') await each('Vitesse', l.filter(p => p.url), p => speed(p))
      if (on('societe')) { const seen = new Set<string>(), cs = l.flatMap(p => { const c = now.current.companies.find(x => x.id === p.companyId); return c?.siren && !seen.has(c.id) && !!seen.add(c.id) ? [c] : [] }); for (const c of cs) { tell(`Registre, ${c.name}`); try { const f = (await findCompany(c.siren!)).find(x => x.siren === c.siren), part = f && Object.fromEntries(changesOf(c, f).filter(x => !x.was).map(x => [x.k, x.now])) as Partial<Company>; if (part && Object.keys(part).length) patch('companies', c.id, part) } catch (e) { no.push(`Registre ${c.name} : ${(e as Error).message}`) } } if (op === 'societe' && !cs.length) no.push('Aucune société avec un SIREN sur ce projet') }
      // Les dernières lectures arrivent dans l'écran juste après
      await new Promise(r => setTimeout(r, 400)); const d = now.current, v = l.map(p => view(d.projects.find(x => x.id === p.id) ?? p, d, today())), m = v.flatMap(x => moves(from.get(x.p.id)!, x)).slice(0, 14); if (m.length) setNews({ at: new Date().toISOString(), l: m }); if (op === 'tout' && !ids) try { localStorage.setItem(LAST, String(Date.now())) } catch { /* sans mémoire */ }
      return `${op === 'tout' ? 'Tout est relu.' : `Fait : ${OPS[op]}.`}${m.length ? `\n\n**Ce qui a changé**\n${m.map(x => `- ${l.length > 1 ? `${x.name} : ` : ''}${x.text}`).join('\n')}` : op === 'tout' ? ' Rien n’a changé depuis la dernière lecture.' : ''}\n\n${v.map(sayView).join('\n\n')}${no.length ? `\n\n**Pas fait**\n${no.map(x => `- ${x}`).join('\n')}` : ''}`
    } finally { tell('') }
  }
  return { step, run, async refresh(ids?: string[]) { const was = news; try { const t = await run('tout', ids), k = news && news !== was ? news.l.length : 0, new0 = k ? `${k} nouveauté${k > 1 ? 's' : ''}` : 'rien de nouveau'; toast(t.includes('**Pas fait**') ? `Relu, ${new0}. Pas fait : ${t.split('**Pas fait**\n- ')[1].split('\n- ').join(' ; ').slice(0, 200)}` : `Tout est relu : ${new0}`) } catch (e) { toast(`Mise à jour arrêtée : ${(e as Error).message}`, true) } } }
}
/** Bouton de l'en-tête : tout relire. À l'ouverture du coffre, ce qui date de plus de douze heures est relu tout seul. */
export function RefreshAll({ page, id }: { page: string; id?: string }) {
  const { own, vault, online } = useApp(), a = useOps(), done = useRef(false)
  useEffect(() => { if (!vault || !online || done.current) return; done.current = true; const t = setTimeout(() => { let last = 0; try { last = +(localStorage.getItem(LAST) ?? 0) } catch { /* sans mémoire */ } if (own.projects.some(p => p.url || p.repo) && Date.now() - last > 12 * 36e5) void a.run('tout').catch(() => {}) }, 4000); return () => clearTimeout(t) }, [!!vault, online])
  const p = page === 'projet' ? own.projects.find(x => x.id === id) : undefined; if (page === 'vue') return null
  return <button className={a.step ? 'pulse upd on' : 'pulse upd'} disabled={!!a.step || !online} title={a.step || `Relire ${p ? `tout ${p.name}` : 'tous les projets'} : site, code, ventes, visites, abonnés, société`} aria-label="Tout mettre à jour" onClick={() => a.refresh(p && [p.id])}><RefreshCw size={16} className={a.step ? 'spin' : ''} aria-hidden /><span>{a.step || 'Mettre à jour'}</span></button>
}

/** Ce qui a bougé à la dernière lecture, à l'ouverture du Dashboard et de la Vue 360 */
export function NewsCard() {
  const { go } = useApp(), x = useNews(), [all, setAll] = useState(false); if (!x?.l.length) return null
  return <section className="card newsc" aria-label="Ce qui a changé"><header><h2>Ce qui a changé</h2><span className="btns"><span className="quiet">lu {ago(x.at)}</span><button className="icon" aria-label="Masquer ce qui a changé" title="Masquer" onClick={() => setNews(null)}><X size={17} /></button></span></header>
    <ul className="mini">{x.l.slice(0, all ? 99 : 4).map((m, i) => <li key={i}><i className={'ndot ' + (m.tone === 'ok' ? 'up' : m.tone === 'non' ? 'down' : '')} aria-hidden /><button className="grow" onClick={() => go(`projet/${m.pid}/${m.page}`)}>{m.text}<small>{m.name}</small></button></li>)}</ul>{x.l.length > 4 && <button className="link" onClick={() => setAll(!all)}>{all ? 'Réduire' : `Voir les ${x.l.length}`}</button>}</section>
}
