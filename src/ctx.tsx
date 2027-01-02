import type { Place } from './types'
import { sameSlow } from './lib/monitor'
import { lockTasks, unlockPart } from './lib/enchaine'
import { whereIs } from './lib/where'
import { Component, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Splash } from './pages/Idle'
import { safeUrl, today } from './lib/logic'
import { buyMove } from './lib/amazon'
import { iconDue, localIcon, readIcon } from './lib/icone'
import { local, localToken } from './lib/local'
import { record } from '../commun/record.js'
import { asMember, expired, ownOnly, pagesFor, rubOf, type Right, type Rub, type Share, type TeamState } from './lib/team'
import { kidOf } from './lib/vault'
import { fixRoute } from './lib/suite'
import { COLLS, PAGES, type Attach, type Check, type Draft, type Coll, type Data, type Item, type Page, type Project, type Store } from './types'

const EMPTY = Object.fromEntries(COLLS.map(c => [c, []])) as unknown as Data
/** Aperçu d'un dossier avec les droits d'une autre personne */
export type View = { projectId: string; parts: Rub[]; right: Right; name: string }
/** Ce que je peux faire dans un projet */
export type Access = { mine: boolean; edit: boolean; parts?: Rub[]; pages?: Page[]; share?: Share }
type Ctx = {
  /** Mes fiches sans celles des dossiers reçus : chiffres, sauvegarde, IA */ own: Data; team: TeamState | null; view: View | null; setView(v: View | null): void; access(projectId?: string): Access
  data: Data; store: Store; demo: boolean; route: string; go(r: string): void
  save<C extends Coll>(c: C, item: Data[C][number], msg?: string): void
  patch<C extends Coll>(c: C, id: string, part: Partial<Data[C][number]>, msg?: string): void
  /** Plusieurs changements d'un coup, avec une seule annulation qui remet tout en place */
  /** who : agent ou règle qui écrit, et pourquoi ; say : ligne d'historique quand rien ne s'affiche */ apply(l: Change[], msg?: string, who?: { by?: string; why?: string; say?: string; /** say est déjà une phrase complète */ full?: boolean }): void
  /** false : on ne sait pas encore si un coffre existe */ metaSure: boolean
  /** Accès ouvert par-dessus la page */ secret: string; setSecret(id: string): void
  /** Ouvre un mouvement d'argent prérempli */
  pay: object | null; setPay(p: object | null): void
  remove(items: [Coll, string][], msg?: string): void
  /** Pièce donnée à un agent, brouillon de mail, menu Créer */ attach: Attach | null; setAttach(a: Attach | null): void; draft: Draft | null; setDraft(d: Draft | null): void; creating: string | null; setCreating(p: string | null): void
  /** Teste si les sites répondent à ce navigateur */ testSites(ids?: string[]): Promise<void>; testing: string[]; /** Diagnostic complet, à la demande : le veilleur en refait un par jour */ auditSites(ids: string[]): Promise<void>; auditing: string[]; /** veilleur de cet ordinateur : il teste même quand aucune page n'est ouverte */ guard: Veille | null; /** projets de cet ordinateur */ locals: Place[]; /** relit un projet local sans rien annoncer */ readLocal(id: string): Promise<Place[] | undefined>; setGuard(x: { notify?: boolean; startup?: boolean }): Promise<void>; online: boolean; /** changements gardés sur l'appareil, pas encore envoyés */ waiting: number
  toast(msg: string, bad?: boolean, undo?: () => void, see?: () => void): void
  project(id?: string): Project | undefined
  vault: CryptoKey | null; setVault(k: CryptoKey | null): void
}
/** part modifie une fiche, item en crée une */
export type Change = { [K in Coll]: { c: K; id: string; part: Partial<Data[K][number]> } | { c: K; item: Data[K][number] } }[Coll]
const C = createContext<Ctx>(null!)
export const useApp = () => useContext(C)
export const newId = () => crypto.randomUUID()
// Adresse « #projet-xxx » <-> page « projet/xxx »
const readHash = () => {
  const h = location.hash.slice(1), m = h.match(/^projet-(.+?)(?:-([a-z]+))?$/)
  if (!m) return h ? fixRoute(h.replace('-', '/')) : 'dashboard'
  return m[2] && m[2] in PAGES ? `projet/${m[1]}/${m[2]}` : 'projet/' + h.slice(7)
}
export const hashOf = (r: string) => '#' + r.replaceAll('/', '-')

const nameOf = (x: any): string => x.title ?? x.label ?? x.name ?? x.address ?? x.text?.slice(0, 80) ?? ''
const LOGGED: Coll[] = ['projects', 'tasks', 'deadlines', 'money', 'docs', 'contacts', 'mailboxes', 'items', 'secrets', 'notes']
const KEEP = 200
const RECHECK = 15 * 60_000
export type Veille = { notify: boolean; /** démarre avec la session ; null si cet ordinateur ne le permet pas */ startup: boolean | null }
/** Délai de fermeture du coffre, choisi par la personne */
export const LOCKS: Record<string, string> = { 5: '5 minutes', 15: '15 minutes', 60: '1 heure', 480: '8 heures' }
export const lockAfter = () => { try { const v = localStorage.getItem('yak-verrou') ?? '5'; return v in LOCKS ? v : '5' } catch { return '5' } }
/** Notification du navigateur, seulement si elle a été acceptée dans Surveillance */
export const canRing = () => { try { return 'Notification' in window && Notification.permission === 'granted' && localStorage.getItem('yak-alertes') === 'oui' } catch { return false } }
export const ring = (title: string, body: string, tag: string) => { if (!canRing()) return; try { const n = new Notification(title, { body, tag: 'yak-' + tag, icon: '/logo.webp' }); n.onclick = () => { window.focus(); location.hash = 'surveillance'; n.close() } } catch { /* navigateur sans notifications */ } }

/** Une erreur d'affichage laisse toujours un moyen de repartir */
export class Guard extends Component<{ children: ReactNode }, { e: Error | null }> {
  state = { e: null as Error | null }
  static getDerivedStateFromError(e: Error) { return { e } }
  render() { return this.state.e ? <div className="gate"><h1>Cette page n’a pas pu s’afficher</h1><p>Tes données ne sont pas touchées. Détail : {this.state.e.message}</p><div className="btns"><button className="btn" onClick={() => { history.replaceState(null, '', '#dashboard'); location.reload() }}>Revenir au Dashboard</button><button className="btn ghost" onClick={() => { history.replaceState(null, '', '#reglages-sauvegarde'); location.reload() }}>Ouvrir la sauvegarde</button></div></div> : this.props.children }
}
export function AppProvider({ store, demo, children }: { store: Store; demo: boolean; children: ReactNode }) {
  const [team, setTeam] = useState<TeamState | null>(null), [view, setView] = useState<View | null>(null), [raw0, setData] = useState<Data>(EMPTY), [seen, setSeen] = useState<Record<string, Check>>(() => { try { return JSON.parse(localStorage.getItem('yvpro-tests') ?? '{}') } catch { return {} } }), [testing, setTesting] = useState<string[]>([]), [auditing, setAuditing] = useState<string[]>([]), [guard, setGuard0] = useState<Veille | null>(null), [locals, setLocals] = useState<Place[]>([]), [online, setOnline] = useState(navigator.onLine), [waiting, setWaiting] = useState(0)
  // Sans fonction de surveillance, le test fait par ce navigateur sert d'état du site
  useEffect(() => store.team?.subscribe(setTeam), [store])
  const full = useMemo<Data>(() => { const raw = { ...raw0, tasks: lockTasks(raw0.tasks) }, have = new Set(raw.checks.filter(c => raw.projects.some(p => p.id === c.id && safeUrl(p.url) === safeUrl(c.url))).map(c => c.id)), more = Object.values(seen).filter(c => raw.projects.some(p => p.id === c.id && safeUrl(p.url) === c.url) && !have.has(c.id)); const list = raw.checks.map(c => { const a = seen[c.id]; return a?.audit && safeUrl(a.url) === safeUrl(c.url) && a.audit.at > (c.audit?.at ?? '') ? { ...c, audit: a.audit } : c }); return { ...raw, checks: [...list.filter(c => !more.some(m => m.id === c.id)), ...more] } }, [raw0, seen]), raw = raw0
  const got = useMemo(() => new Map((team?.shares ?? []).filter(s => s.ownerId !== team!.me.id && s.state === 'accepte' && !expired(s, today())).map(s => [s.projectId, s])), [team])
  const data = useMemo(() => view ? asMember(full, view.projectId, view.parts) : full, [full, view]), own = useMemo(() => ownOnly(data, new Set([...got.keys(), ...data.projects.filter(p => p.by).map(p => p.id)])), [data, got])
  const [ready, setReady] = useState<Set<Coll>>(new Set())
  const [metaSure, setMetaSure] = useState(false), [secret, setSecret] = useState('')
  const [error, setError] = useState('')
  const [route, setRoute] = useState(readHash)
  const [note, setNote] = useState<{ msg: string; bad?: boolean; undo?: () => void; see?: () => void } | null>(null)
  const [vault, setVault] = useState<CryptoKey | null>(null)
  const [attach, setAttach] = useState<Attach | null>(null), [draft, setDraft] = useState<Draft | null>(null), [creating, setCreating] = useState<string | null>(null)
  const [pay, setPay] = useState<object | null>(null)
  const timer = useRef<number>(undefined), kid = data.meta.find(m => m.id === 'vault')?.kid, held = useRef(vault); held.current = vault
  // La clé a changé sur un autre appareil : continuer avec l'ancienne rendrait les nouveaux accès illisibles
  useEffect(() => { if (held.current && kid !== undefined && kidOf(held.current) !== kid) setVault(null) }, [kid])

  const toast = useCallback((msg: string, bad?: boolean, undo?: () => void, see?: () => void) => {
    setNote({ msg, bad, undo, see }); clearTimeout(timer.current)
    timer.current = window.setTimeout(() => setNote(null), bad || undo ? 7000 : 2600)
  }, [])
  // Repasse devant les fenêtres ouvertes à chaque message
  const zone = useRef<HTMLDivElement>(null)
  useEffect(() => { const z = zone.current; if (!z?.showPopover) return; if (z.matches(':popover-open')) z.hidePopover(); if (note) z.showPopover() }, [note])
  useEffect(() => {
    const offs = COLLS.map(c => store.subscribe(c, (rows, sure) => {
      if (c === 'meta') setMetaSure(sure)
      setData(d => ({ ...d, [c]: rows })); setReady(r => r.has(c) ? r : new Set(r).add(c))
    }, e => setError(e.message)))
    return () => offs.forEach(f => f())
  }, [store])
  useEffect(() => {
    // Retour et suivant ramènent à l'endroit exact où tu étais dans la page
    try { history.scrollRestoration = 'manual' } catch { /* vieux navigateur */ }
    let t = 0, stop = 0; const keep = () => { clearTimeout(t); t = window.setTimeout(() => { try { history.replaceState({ ...history.state, y: Math.round(scrollY) }, '') } catch { /* cadre restreint */ } }, 160) }
    const back = (e: PopStateEvent) => { clearTimeout(t); setRoute(readHash()); const y = +(e.state?.y ?? 0), end = performance.now() + 1500, me = ++stop, step = () => { if (me !== stop) return; scrollTo(0, y); if (Math.abs(scrollY - y) > 2 && performance.now() < end) requestAnimationFrame(step) }; requestAnimationFrame(step) }
    const f = () => setRoute(readHash()), hand = () => { stop++ }
    addEventListener('hashchange', f); addEventListener('popstate', back); addEventListener('scroll', keep, { passive: true }); addEventListener('wheel', hand, { passive: true }); addEventListener('touchstart', hand, { passive: true })
    return () => { stop++; clearTimeout(t); removeEventListener('hashchange', f); removeEventListener('popstate', back); removeEventListener('scroll', keep); removeEventListener('wheel', hand); removeEventListener('touchstart', hand) }
  }, [])
  // Le coffre se referme après 5 minutes sans activité, même si l'onglet était en veille
  useEffect(() => {
    if (!vault) return
    let last = Date.now()
    const check = () => { if (Date.now() - last > +lockAfter() * 60_000) { setVault(null); toast(`Coffre verrouillé après ${LOCKS[lockAfter()].toLowerCase()} sans activité`) } }
    const seen = () => { check(); last = Date.now() }
    const ev = ['pointerdown', 'keydown'] as const
    ev.forEach(e => addEventListener(e, seen, true)); document.addEventListener('visibilitychange', check)
    const i = setInterval(check, 10_000)
    return () => { ev.forEach(e => removeEventListener(e, seen, true)); document.removeEventListener('visibilitychange', check); clearInterval(i) }
  }, [vault, toast])

  // Les relevés faits par ce navigateur restent sur cet appareil
  useEffect(() => { try { if (!demo && Object.keys(seen).length) localStorage.setItem('yvpro-tests', JSON.stringify(seen)) } catch { /* stockage indisponible */ } }, [seen, demo])
  useEffect(() => { const f = () => setOnline(navigator.onLine); addEventListener('online', f); addEventListener('offline', f); return () => { removeEventListener('online', f); removeEventListener('offline', f) } }, [])
  useEffect(() => store.pending?.subscribe((n, lost) => { setWaiting(n); if (lost) toast(lost, true) }), [store, toast])
  const memory = useRef(seen); memory.current = seen
  const sites = useRef<Project[]>([]); sites.current = raw.projects
  const seeded = useRef(false), took = useRef(0)
  /** Donne au veilleur la liste des sites et reçoit ses relevés. Rend faux s'il n'est pas là. */
  const sync = useCallback(async (more: { test?: string[]; notify?: boolean; startup?: boolean } = {}): Promise<{ offline: boolean; checks: Check[]; locals: Place[] } | null> => {
    if (demo || !localToken()) return null
    const l = sites.current.flatMap(p => { const url = safeUrl(p.url); return url && !p.by && (p.status !== 'pause' || more.test?.includes(p.id)) ? [{ id: p.id, name: p.name, url, watch: p.watch, maint: p.maint }] : [] }), places = sites.current.flatMap(p => p.local && !p.by && (p.status !== 'pause' || more.test?.includes(p.id)) ? [{ id: p.id, name: p.name, path: p.local, url: p.localUrl, maint: p.maint }] : []); if (!l.length && !places.length) return null
    let r: { checks: Check[]; locals: Place[]; offline: boolean } & Veille; try { r = await local('veille', { sites: l, places, ...(!seeded.current && { seed: Object.values(memory.current) }), ...more }) } catch (e) { if (more.startup !== undefined) throw e; return null }
    seeded.current = true; took.current = Date.now(); setGuard0(g => g && g.notify === r.notify && g.startup === r.startup ? g : { notify: r.notify, startup: r.startup })
    setLocals(o => JSON.stringify(o) === JSON.stringify(r.locals) ? o : r.locals)
    setSeen(s => r.checks.some(c => s[c.id]?.checkedAt !== c.checkedAt || s[c.id]?.audit?.at !== c.audit?.at) ? { ...s, ...Object.fromEntries(r.checks.map(c => [c.id, c])) } : s); return r
  }, [demo])
  const readLocal = useCallback(async (id: string) => (await sync({ test: [id] }))?.locals, [sync])
  const setGuard = useCallback(async (x: { notify?: boolean; startup?: boolean }) => { if (!await sync(x)) throw new Error('Le veilleur ne répond pas : relance YAK avec le fichier de démarrage') }, [sync])
  const testSites = useCallback(async (ids?: string[]) => {
    if (demo) { toast('La vérification marche dans ta version installée, pas dans cette démonstration'); return }
    // Une page en https ne peut pas tester un site en http ; en pause, on ne teste pas tout seul
    const l = sites.current.filter(p => ids ? ids.includes(p.id) : p.status !== 'pause').flatMap(p => { const url = safeUrl(p.url); return url && (url.startsWith('https:') || location.protocol === 'http:') ? [{ id: p.id, url }] : [] })
    const near = ids?.length ? sites.current.filter(p => ids.includes(p.id) && p.local && !safeUrl(p.url)) : []
    if (near.length && near.length === ids!.length) { setTesting(ids!); const by = await sync({ test: ids }); setTesting([]); return toast(by ? 'Projet local relu' : 'Le veilleur ne répond pas : relance YAK avec le fichier de démarrage', !by) }
    if (!l.length || !navigator.onLine) return
    if (ids) setTesting(l.map(p => p.id)); const by = await sync(ids && { test: ids }); if (by) {
      setTesting([]); if (!ids) return; const r = by.checks.filter(c => ids.includes(c.id)), n = r.filter(c => c.ok).length
      return toast(by.offline ? 'Aucun site ne répond : vérifie ta connexion' : r.length === 1 ? n ? 'Le site répond' : 'Le site ne répond pas' : `${n} site${n > 1 ? 's' : ''} sur ${r.length} ${n > 1 ? 'répondent' : 'répond'}`, by.offline || n < r.length)
    }
    setTesting(l.map(p => p.id))
    const res = await Promise.all(l.map(async (p): Promise<Check> => { const was = memory.current[p.id], pr = sites.current.find(x => x.id === p.id)
      // Le lanceur fait un vrai test, comme un visiteur : code de réponse, pages suivies, certificat et domaine
      if (localToken()) try { const same = was?.url === p.url ? was : undefined, slow = !same?.slowAt || same.registrar === undefined || Date.now() - +new Date(same.slowAt) > (same.domainExpires ? 864e5 : 36e5), r = await local<{ ok: boolean; status?: number; ms?: number; error?: string; pages: NonNullable<Check['pages']>; ssl?: string; dom?: string; registrar?: string; time?: Check['time'] }>('check', { url: p.url, watch: pr?.watch ?? [], slow }), at = new Date().toISOString(); return { ...p, ok: r.ok, status: r.status ?? undefined, ms: r.ms ?? undefined, error: r.error ?? undefined, pages: r.pages, sslExpires: r.ssl ?? same?.sslExpires ?? null, domainExpires: r.dom ?? same?.domainExpires ?? null, registrar: r.registrar ?? same?.registrar ?? null, time: r.time, slowAt: slow ? at : same?.slowAt, checkedAt: at, real: true } satisfies Check } catch { /* lanceur absent : test simple par le navigateur */ }
      const t0 = performance.now(); let ok = true; try { await fetch(p.url, { mode: 'no-cors', cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(12_000) }) } catch { ok = false } return { ...p, ok, ms: Math.round(performance.now() - t0), checkedAt: new Date().toISOString(), local: true } satisfies Check }))
    setTesting([])
    // Tout échoue d'un coup : c'est la connexion, pas les sites
    if (res.length > 1 && res.every(c => !c.ok)) { if (ids || !navigator.onLine) toast('Aucun site ne répond : vérifie ta connexion', true); return }
    if (ids) { const n = res.filter(c => c.ok).length; toast(res.length === 1 ? n ? 'Le site répond' : 'Le site ne répond pas à ton navigateur' : `${n} site${n > 1 ? 's' : ''} sur ${res.length} ${n > 1 ? 'répondent' : 'répond'}`, n < res.length) }
    const net = sameSlow(res.filter(c => c.ok).map(c => ({ c: memory.current[c.id], ms: c.ms })))
    // Une alerte sur l'ordinateur à l'ouverture et à la fin d'un incident, si tu l'as demandé
    if (!ids) for (const c of res) { const pr = sites.current.find(p => p.id === c.id), x = record(memory.current[c.id]?.url === c.url ? memory.current[c.id] : null, { ok: c.ok, net, ms: c.ms, error: c.error ?? 'Pas de réponse', pages: c.ok ? c.pages : undefined }, c.checkedAt, { day: today(), quiet: (pr?.maint ?? '') > c.checkedAt }); if (pr) { x.opened.forEach(i => ring(`${pr.name} : ${i.kind === 'panne' ? 'site en panne' : i.kind === 'lent' ? 'site lent' : 'page à vérifier'}`, i.why, c.id)); x.closed.forEach(i => ring(`${pr.name} : c’est réglé`, i.kind === 'panne' ? 'Le site répond de nouveau' : 'Incident terminé', c.id)) } }
    setSeen(s => ({ ...s, ...Object.fromEntries(res.map(c => { const { opened: _o, closed: _c, ...mem } = record(s[c.id]?.url === c.url ? s[c.id] : null, { ok: c.ok, net, ms: c.ms, error: c.error ?? 'Pas de réponse à ton navigateur', pages: c.ok ? c.pages : undefined }, c.checkedAt, { day: today(), quiet: (sites.current.find(p => p.id === c.id)?.maint ?? '') > c.checkedAt }); return [c.id, { ...c, ...(s[c.id]?.url === c.url && s[c.id].audit && { audit: s[c.id].audit }), ...mem }] })) }))
  }, [demo, toast, sync])
  const inAudit = useRef(false)
  const auditSites = useCallback(async (ids: string[]) => {
    if (demo) { if (ids) toast('Le diagnostic marche dans ta version installée'); return }
    if (!localToken()) { if (ids) toast('Ouvre YAK avec le fichier de démarrage : c’est lui qui lit tes sites', true); return }
    if (inAudit.current) { if (ids) toast('Un diagnostic est déjà en cours'); return }
    const l = sites.current.filter(p => { return !!safeUrl(p.url) && ids.includes(p.id) }); if (!l.length || !navigator.onLine) return
    await sync(); inAudit.current = true; setAuditing(l.map(p => p.id)); const no: string[] = []
    // Un site après l'autre : le diagnostic ne doit pas fausser les temps de réponse
    try { for (const p of l) { const url = safeUrl(p.url)!; try { const a = await local<NonNullable<Check['audit']>>('diagnostic', { id: p.id }); setSeen(s => s[p.id]?.url === url ? { ...s, [p.id]: { ...s[p.id], audit: a } } : s[p.id] ? s : { ...s, [p.id]: { id: p.id, url, ok: true, checkedAt: a.at, real: true, audit: a } }) } catch (e) { no.push(`${p.name} : ${(e as Error).message}`) } setAuditing(x => x.filter(i => i !== p.id)) } } finally { inAudit.current = false; setAuditing([]) }
    toast(no.length ? no.join(' ; ').slice(0, 220) : l.length > 1 ? `${l.length} sites diagnostiqués` : 'Diagnostic terminé', no.length > 0)
  }, [demo, toast, sync])
  const loaded = ready.size === COLLS.length, auto = !demo && loaded && raw.projects.length > 0
  // La corbeille se vide seule au bout de 30 jours
  useEffect(() => { if (!loaded) return; const lim = new Date(Date.now() - 30 * 864e5).toISOString(), l = raw.trash.filter(x => x.at < lim); if (l.length) store.remove(l.map(x => ['trash', x.id])).catch(() => {}) }, [loaded])
  // Le veilleur répond vite et fait les tests lui-même : la page relit son carnet. Sans lui, elle teste toutes les 15 minutes.
  const tested = useRef(0)
  useEffect(() => { if (!auto) return; const go = () => { if (document.visibilityState !== 'visible') return; if (Date.now() - took.current < 2 * 60_000) void sync(); else if (Date.now() - tested.current > RECHECK - 5000) { tested.current = Date.now(); void testSites() } }; go(); const soon = setTimeout(go, 12_000), i = setInterval(go, 30_000); document.addEventListener('visibilitychange', go); return () => { clearTimeout(soon); clearInterval(i); document.removeEventListener('visibilitychange', go) } }, [auto, testSites, sync])

  // Chaque projet prend l'icône de son site, une fois, puis se met à jour si le site change de logo
  const tried = useRef(new Map<string, number>())
  useEffect(() => {
    if (!auto || !localToken()) return; let stop = false
    void (async () => { for (const p of sites.current.filter(p => iconDue(p) && !got.has(p.id))) {
      const k = p.id + safeUrl(p.url); if (stop || !navigator.onLine) return; if (Date.now() - (tried.current.get(k) ?? 0) < 6 * 36e5) continue; tried.current.set(k, Date.now())
      try { const icon = await readIcon(p.url!), now = sites.current.find(x => x.id === p.id); if (now && safeUrl(now.url) === icon.of) await store.save('projects', { ...now, icon }) } catch { /* site muet ou sans icône : le symbole du projet reste */ }
    }
      // Sans site : le logo vient du dossier de l'ordinateur, et suit le fichier s'il change
      for (const p of sites.current.filter(p => p.local && !p.by && !p.logo && !safeUrl(p.url) && (!p.icon || p.icon.of.startsWith('local:')))) { if (stop) return; const k = p.id + p.local; if (Date.now() - (tried.current.get(k) ?? 0) < 36e5) continue; tried.current.set(k, Date.now()); try { const icon = await localIcon(p.local!, p.icon?.of), now = sites.current.find(x => x.id === p.id); if (icon && now && !now.logo) await store.save('projects', { ...now, icon }) } catch { /* pas de logo dans ce dossier */ } }
    })()
    return () => { stop = true }
  }, [auto, raw.projects.map(p => p.id + p.url + p.local).join()])

  const value = useMemo<Ctx>(() => {
    const fail = (e: Error) => toast(`Non enregistré : ${(e as { code?: string }).code ?? e.message}`, true)
    const write = (pid: string, text: string, who?: { by?: string; why?: string }) => store.save('journal', { id: newId(), projectId: pid, text, at: new Date().toISOString(), ...(who?.by && { by: who.by }), ...(who?.why && { why: who.why.slice(0, 300) }) }).catch(fail)
    const pidOf = (c: Coll, item: { id: string }) => !LOGGED.includes(c) || got.has((item as { projectId?: string }).projectId ?? '') ? undefined : c === 'projects' ? item.id : (item as { projectId?: string }).projectId
    /** Achat fournisseur créé, modifié ou supprimé : le stock du produit suit */
    const stockOf = (was: Item | null, now: Item | null) => (was ?? now)?.type === 'achat' ? buyMove(was, now, data.items) : []
    const access = (pid?: string): Access => { if (view) return pid === view.projectId || !pid ? { mine: false, edit: view.right === 'modification', parts: view.parts, pages: pagesFor(view.parts) } : { mine: true, edit: true }; const s = pid ? got.get(pid) : undefined; return s ? { mine: false, edit: s.right === 'modification', parts: s.parts, pages: pagesFor(s.parts), share: s } : pid && data.projects.find(p => p.id === pid)?.by ? { mine: false, edit: false, parts: [], pages: ['apercu'] } : { mine: true, edit: true } }
    /** Refus dit tout de suite, au lieu d'un échec venu de la base */
    const refused = (l: { c: Coll; x: { id?: string; projectId?: string; type?: string } }[]) => { for (const { c, x } of l) { const pid = c === 'projects' ? x.id : x.projectId, a = access(pid); if (view && c !== 'journal') return a.edit ? 'Aperçu : rien n’est enregistré' : 'Lecture seule : cette personne ne peut rien changer'; if (a.mine) continue; if (c === 'projects') return `Seul ${a.share?.ownerName ?? 'son propriétaire'} peut modifier ce projet`; if (!a.edit) return `Dossier en lecture seule. Demande le droit de modifier à ${a.share?.ownerName ?? 'son propriétaire'}`; const r = rubOf(c, x); if (!r || !a.parts!.includes(r)) return 'Cette rubrique n’est pas partagée avec toi' } return '' }
    const goTo = (r: string) => { setRoute(r); try { if (location.hash !== hashOf(r)) { history.replaceState({ ...history.state, y: Math.round(scrollY) }, ''); history.pushState({ y: 0 }, '', hashOf(r)) } } catch { /* cadre restreint */ } scrollTo(0, 0) }
    const apply = (l0: Change[], msg?: string, who?: { by?: string; why?: string; say?: string; /** say est déjà une phrase complète */ full?: boolean }) => {
      const l = l0.map(ch => ch.c === 'tasks' && !('part' in ch) ? { ...ch, item: unlockPart(ch.item) } : ch) as Change[]
      const no = refused(l.flatMap(ch => { const old = 'part' in ch ? (data[ch.c] as { id: string }[]).find(x => x.id === ch.id) : undefined, x = 'part' in ch ? { ...old, ...ch.part } : ch.item; return [...(old ? [{ c: ch.c, x: old }] : []), { c: ch.c, x }] as never[] })); if (no) return toast(no, true)
      const owner = (pid?: string) => got.get(pid ?? '')?.ownerId ?? ''
      if (l.some(ch => { if (!('part' in ch) || ch.c === 'projects' || !('projectId' in ch.part)) return false; const old = (data[ch.c] as { id: string; projectId?: string }[]).find(x => x.id === ch.id); return !!old && owner(old.projectId) !== owner((ch.part as { projectId?: string }).projectId) })) return toast('Une fiche reste chez le propriétaire du dossier. Recrée-la dans l’autre dossier.', true)
      const back: (() => Promise<void>)[] = [], all = [...l]; let say = msg, first: { c: Coll; x: { id: string } } | undefined, plain = true
      for (const ch of l) if (ch.c === 'items') { const was = 'part' in ch ? data.items.find(i => i.id === ch.id) ?? null : null, mv = stockOf(was, 'part' in ch ? was && { ...was, ...ch.part } as Item : ch.item as Item); for (const m of mv) { all.push({ c: 'items', id: m.id, part: m.part }); if (say) say += `. ${m.part.stock} en stock, ${m.part.way} en route` } }
      // Les messages suivent la tâche dans son nouveau projet
      for (const ch of l) if (ch.c === 'tasks' && 'part' in ch && 'projectId' in ch.part) for (const m of data.comments) if (m.on === ch.id && m.projectId !== ch.part.projectId) all.push({ c: 'comments', id: m.id, part: { projectId: ch.part.projectId } })
      const lot = l.length > 1 && l.every(x => x.c === l[0].c)
      for (const ch of all) {
        const c = ch.c, id = 'part' in ch ? ch.id : ch.item.id, old0 = (data[c] as { id: string }[]).find(x => x.id === id), old = (c === 'tasks' && old0 ? unlockPart(old0 as never) : old0) as Record<string, unknown> & { id: string } | undefined
        if ('part' in ch) { store.patch(c, id, ch.part as never).catch(fail); if (!old) { plain = false; continue } first ??= { c, x: { ...old, ...ch.part } }; back.push(() => store.patch(c, id, Object.fromEntries(Object.keys(ch.part).map(k => [k, old[k]])) as never)) }
        else { store.save(c, ch.item as never).catch(fail); first ??= { c, x: ch.item }; if ((ch.item as { path?: string }).path) plain = false; back.push(() => old ? store.save(c, old as never) : store.remove([[c, id]])) }
      }
      const label = who?.full ? who.say : msg ?? who?.say; if (!label) return
      const pid = first && pidOf(first.c, first.x), text = (word: string) => first!.c === 'projects' || lot || who?.full ? word : `${word} : ${nameOf(first!.x)}`
      const made = l.length === 1 && !('part' in l[0]) ? l[0] : undefined, spot = made ? whereIs(made.c, made.item as { id: string }, route) : ''
      if (say) toast(say, false, plain ? () => { Promise.all(back.map(f => f())).catch(fail); if (pid) write(pid, text(`Annulé, ${msg![0].toLowerCase()}${msg!.slice(1)}`)); toast('Annulé') } : undefined, spot && !document.querySelector('dialog[open] dialog[open]') ? () => goTo(spot) : undefined)
      // Sans projet, on garde quand même la trace de ce qu'un agent ou une règle a fait
      if (!pid) { if (who?.by) write('', text(label), who); return }
      write(pid, text(label), who)
      const old = data.journal.filter(j => j.projectId === pid).sort((a, b) => b.at.localeCompare(a.at)).slice(KEEP)
      if (old.length) store.remove(old.map(j => ['journal', j.id])).catch(fail)
    }
    return {
      data, own, team, view, setView, access, store, demo, route, toast, vault, setVault, apply,
      go: goTo,
      save(c, item, msg) { apply([{ c, item } as unknown as Change], msg) },
      patch(c, id, part, msg) { apply([{ c, id, part } as unknown as Change], msg) },
      testSites, testing, auditSites, auditing, guard, setGuard, locals, readLocal, online, waiting,
      attach, setAttach, draft, setDraft, creating, setCreating, pay, setPay, metaSure, secret, setSecret,
      remove(first, msg) {
        // Les messages d'une tâche partent avec elle ; dans un dossier reçu, seulement les miens
        const gone = new Set(first.filter(x => x[0] === 'tasks').map(x => x[1])), items: [Coll, string][] = [...first, ...data.comments.filter(m => gone.has(m.on) && !first.some(x => x[1] === m.id) && (access(m.projectId).mine || m.byId === team?.me.id)).map(m => ['comments', m.id] as [Coll, string])]
        const no = refused(items.flatMap(([c, id]) => { const x = (data[c] as { id: string }[]).find(y => y.id === id); return x ? [{ c, x: x as { id: string } }] : [] })); if (no) return toast(no, true)
        // Un fichier envoyé est effacé pour de bon : pas d'annulation possible dans ce cas
        const old = items.flatMap(([c, id]) => { const x = (data[c] as { id: string; path?: string }[]).find(y => y.id === id); return x && c !== 'checks' ? [[c, x] as const] : [] }), safe = !old.some(x => x[1].path)
        store.remove(items).catch(fail)
        // Gardé 30 jours, sauf les accès, les fichiers effacés et ce qui appartient à un autre
        const keep = old.filter(([c, x]) => !['secrets', 'meta', 'sync', 'trash', 'journal'].includes(c) && !x.path && !got.has(c === 'projects' ? x.id : (x as { projectId?: string }).projectId ?? '')), bin = keep.length ? { id: newId(), name: nameOf(keep[0][1]).slice(0, 120) || 'Sans titre', at: new Date().toISOString(), rows: keep.map(([c, item]) => ({ c, item })) } : null
        const put = !!bin && JSON.stringify(bin).length < 600_000; if (put) store.save('trash', bin!).catch(() => {})
        // Un achat en route supprimé : ses unités ne sont plus attendues
        const moved = old.flatMap(([c, x]) => c === 'items' ? stockOf(x as unknown as Item, null) : []).filter(m => !items.some(([, id]) => id === m.id)), before = moved.map(m => data.items.find(i => i.id === m.id)!)
        moved.forEach(m => store.patch('items', m.id, m.part).catch(fail))
        // Le contenu diffusé ne vise plus un projet supprimé
        const dead = new Set(items.filter(x => x[0] === 'projects').map(x => x[1])), bound = data.shared.filter(x => x.projects?.some(y => dead.has(y)))
        bound.forEach(x => store.patch('shared', x.id, { projects: x.projects!.filter(y => !dead.has(y)) }).catch(fail))
        const note = (word: string) => old.filter(([c, x]) => LOGGED.includes(c) && !got.has((x as { projectId?: string }).projectId ?? '') && c !== 'projects' && (x as { projectId?: string }).projectId && !items.some(([k, i]) => k === 'projects' && i === (x as { projectId?: string }).projectId)).slice(0, 20).forEach(([, x]) => store.save('journal', { id: newId(), projectId: (x as unknown as { projectId: string }).projectId, text: `${word} : ${nameOf(x)}`, at: new Date().toISOString() }).catch(() => {}))
        if (msg) note('Supprimé')
        if (msg) toast(msg, false, safe ? () => { Promise.all([...(put ? [store.remove([['trash', bin!.id]])] : []), ...old.map(([c, x]) => store.save(c, x as never)), ...before.map(o => store.patch('items', o.id, { stock: o.stock, way: o.way })), ...bound.map(x => store.patch('shared', x.id, { projects: x.projects }))]).catch(fail); note('Remis en place'); toast('Remis en place') } : undefined)
      },
      project: id => data.projects.find(p => p.id === id),
    }
  }, [data, own, team, view, got, store, demo, route, toast, vault, pay, attach, draft, creating, metaSure, secret, testSites, testing, auditSites, auditing, guard, setGuard, locals, readLocal, online, waiting])

  if (error) return <div className="gate"><h1>Lecture impossible</h1><p>{error}</p><button className="btn" onClick={() => location.reload()}>Réessayer</button></div>
  if (!loaded) return <Splash />
  return <C.Provider value={value}><Guard>{children}</Guard><div className="toast-zone" role="status" popover="manual" ref={zone}>{note && <div className={note.bad ? 'toast bad' : 'toast'}>{note.msg}{note.see && <button onClick={() => { setNote(null); note.see!() }}>Voir</button>}{note.undo && <button onClick={note.undo}>Annuler</button>}</div>}</div></C.Provider>
}
