import type { SupabaseClient } from '@supabase/supabase-js'
import { COLLS, type Coll, type Project, type Store } from '../types.ts'
import type { Cache, Op } from './cache.ts'
import type { Activity, AdminLog, Member, Right, Role, Rub, Share, Team, TeamState } from './team.ts'

type Row = { proprio: string; coll: Coll; id: string; data: any }
type Got = { proprio: string; proprio_nom: string; proprio_email: string; projet: any }
const PAGE = 1000, NET = /fetch|network|Failed to|Load failed|aborted|timed? ?out/i
/** Jamais mis en attente : un accès chiffré avec une ancienne clé serait perdu */ const LIVE: Coll[] = ['secrets', 'meta']
const idle = (f: () => void) => { if (typeof requestIdleCallback === 'function') requestIdleCallback(() => f(), { timeout: 3000 }); else f() }
/** Une erreur de la base, dite clairement */
export function plainError(e: { code?: string; message?: string } | null | undefined): Error {
  const m = e?.message ?? ''; return Object.assign(new Error(NET.test(m) ? 'Pas de connexion : rien n’a été enregistré' : e?.code === '42501' || /row-level security|permission denied/i.test(m) ? 'Tu n’as pas le droit de faire ce changement' : e?.code === '23505' ? 'Existe déjà' : /JWT|refresh token/i.test(m) ? 'Ta session a expiré : reconnecte-toi' : m || 'Erreur inconnue'), { code: NET.test(m) ? 'reseau' : e?.code })
}
/** Une fiche reçue d'un autre, mal formée, ne doit jamais bloquer l'écran */
const DAYS = ['date', 'due', 'end', 'start', 'anchor', 'createdAt', 'updatedAt', 'expires', 'doneAt'], NEED: Partial<Record<Coll, string[]>> = { deadlines: ['date', 'title'], money: ['date', 'label'], tasks: ['title'], notes: ['updatedAt'], items: ['title', 'type', 'state'], comments: ['on', 'text'], contacts: ['name'], docs: ['title'], projects: ['name'], journal: ['at'] }
export const sane = (x: { coll: Coll; data: any }) => !!x.data && typeof x.data === 'object' && !(NEED[x.coll] ?? []).some(k => typeof x.data[k] !== 'string') && !DAYS.some(k => x.data[k] !== undefined && x.data[k] !== null && !/^\d{4}-\d{2}-\d{2}/.test(x.data[k]))
const bad = (r: { error: any }) => { if (r.error) throw plainError(r.error) }

export function supaStore(db: SupabaseClient, uid: string, extra: Partial<Store> = {}, cache?: Cache): Store & { stop(): void; settle(): Promise<number> } {
  const rows = Object.fromEntries(COLLS.map(c => [c, new Map<string, { o: string; d: any }>()])) as Record<Coll, Map<string, { o: string; d: any }>>
  const subs = new Map<Coll, { next: (r: any, sure: boolean) => void; fail: (e: Error) => void }>(), queue = new Map<string, Promise<unknown>>(); let got: Got[] = [], ready = false, stopped = false, wanted = false, last = 0, reading: Promise<void> | null = null, fresh = false
  // Changements faits hors ligne : gardés sur l'appareil, renvoyés dans l'ordre au retour du réseau
  let ops: [number, Op][] = [], sending: Promise<void> | null = null, loaded: Promise<void> | null = null, snapTimer: ReturnType<typeof setTimeout> | undefined, local0 = -1; const waits = new Set<(n: number, lost?: string) => void>()
  const emit = (c: Coll) => { if (ready) subs.get(c)?.next([...rows[c].values()].map(x => x.d), fresh); keep() }
  const keep = () => { if (!cache || !fresh || snapTimer || stopped) return; snapTimer = setTimeout(() => { snapTimer = undefined; if (!stopped) idle(() => cache.snap({ rows: COLLS.flatMap(c => [...rows[c]].map(([id, x]) => [c, id, x.o, x.d])), got }).catch(() => {})) }, 1500) }
  const tell = (lost?: string) => waits.forEach(f => f(ops.length, lost)), waiting = (c: string, id: string) => ops.some(x => x[1].c === c && x[1].id === id)
  const put = (x: Op) => { const m = rows[x.c as Coll], was = m.get(x.id); if (x.k === 'remove') m.delete(x.id); else if (x.k === 'save') m.set(x.id, { o: x.o, d: x.d }); else if (was) { const d = { ...was.d, ...x.d }; x.gone?.forEach(k => delete d[k]); m.set(x.id, { o: was.o, d }) } }
  const park = async (x: Op) => { const n = await cache?.add(x).catch(() => undefined); ops.push([n ?? local0--, x]); tell(); again() }
  // Le réseau peut revenir sans que le navigateur le dise
  let retry: ReturnType<typeof setTimeout> | undefined; const again = () => { if (retry || stopped) return; retry = setTimeout(async () => { retry = undefined; if (stopped || !ops.length) return; await flush(); if (ops.length) again(); else reload() }, 15_000) }
  /** Sans session valable, la base refuserait tout : on attend au lieu de perdre le changement */
  const cut = async (e: any) => e?.code === 'reseau' || !!db.auth && !(await db.auth.getSession()).data.session
  const deliver = async (x: Op) => { const c = x.c as Coll
    if (x.k === 'save') await sendSave(c, x.id, x.o, x.d)
    else if (x.k === 'patch') bad(await db.rpc('modifier_fiche', { p: x.o, c, i: x.id, ajout: x.d, retrait: x.gone ?? [] }))
    else { const r = await db.from('fiches').delete().eq('proprio', x.o).eq('coll', c).in('id', [x.id]).select('id'); bad(r); if (!r.data!.length && x.o !== uid) throw plainError({ code: '42501' }) } }
  const flush = (): Promise<void> => sending ??= (async () => { while (ops.length && !stopped) { const [n, x] = ops[0]; let lost = ''; try { await deliver(x) } catch (e) { if (await cut(e)) return; lost = `Un changement fait hors ligne n’a pas pu être enregistré${x.d?.title ? ` (${x.d.title})` : ''} : ${(e as Error).message}` } ops.shift(); await cache?.drop(n).catch(() => {}); tell(lost || undefined) } })().finally(() => { sending = null })
  async function sendSave(c: Coll, id: string, o: string, d: any, known = true) { const change = () => db.from('fiches').update({ data: d }).eq('proprio', o).eq('coll', c).eq('id', id).select('id'); if (known) { const r = await change(); bad(r); if (r.data!.length) return } const r = await insert(o, c, id, d); if (r.error?.code === '23505') { const q = await change(); bad(q); if (!q.data!.length) throw plainError({ code: '42501' }) } else bad(r) }
  const warm = () => loaded ??= (async () => { if (!cache) return; const { snap, ops: old } = await cache.load(); ops = [...old, ...ops]; if (snap && !ready) { got = snap.got; for (const [c, id, o, d] of snap.rows) rows[c as Coll]?.set(id, { o, d }); ops.forEach(x => put(x[1])); ready = true; COLLS.forEach(emit) } if (ops.length) tell() })().catch(() => {})
  const mine = (c: Coll, id: string) => rows[c].get(id)?.o === uid
  /** Un projet à moi l'emporte toujours sur un dossier reçu qui porterait le même identifiant */
  const theirs = (pid?: string) => pid && !mine('projects', pid) ? got.find(g => g.projet.id === pid)?.proprio : undefined
  const ownerOf = (c: Coll, id: string, item?: any) => rows[c].get(id)?.o ?? (c === 'projects' ? uid : theirs(c === 'checks' ? id : item?.projectId) ?? uid)
  /** Les gros groupes se lisent en même temps. On reprend après la dernière fiche lue : une suppression entre deux pages n'en fait sauter aucune. */
  async function fetchAll(): Promise<[Row[], { data: any }]> {
    touched.clear(); queue.forEach((_, k) => touched.add(k))
    const part = async (l: Coll[]) => { const out: Row[] = []; for (let at = ''; ;) { let q = db.from('fiches').select('proprio,coll,id,data').in('coll', l); if (at) q = q.or(at); const r = await q.order('proprio').order('coll').order('id').limit(PAGE); bad(r); const x = r.data as Row[], z = x.at(-1); if (!z) return out; out.push(...x); if (x.length < PAGE && x.length < 200) return out; at = `proprio.gt.${z.proprio},and(proprio.eq.${z.proprio},coll.gt.${z.coll}),and(proprio.eq.${z.proprio},coll.eq.${z.coll},id.gt.${z.id})` } }
    const big: Coll[] = ['tasks', 'money', 'items', 'journal', 'contacts', 'docs'], [d, ...l] = await Promise.all([db.rpc('dossiers_recus'), ...big.map(c => part([c])), part(COLLS.filter(c => !big.includes(c)))]); bad(d); return [l.flat(), d]
  }
  /** Lit tout, par pages. Les règles de la base ne rendent que mes fiches et celles qu'on partage avec moi. */
  async function read() {
    await warm()
    // Compte suspendu, ou code de connexion demandé depuis : ne pas confondre avec un compte vide
    const early = ops.length ? null : fetchAll(); early?.catch(() => {})
    const me = await db.rpc('bonjour'); bad(me); if (!me.data?.actif) { COLLS.forEach(c => rows[c].clear()); got = []; ready = fresh = false; await cache?.clear().catch(() => {}); ops = []; throw Object.assign(new Error('Ton accès est fermé, ou un code de connexion est maintenant demandé. Recharge la page.'), { code: 'ferme' }) }
    await flush()
    if (!early) { touched.clear(); queue.forEach((_, k) => touched.add(k)) }
    const [seen, d] = await (early ?? fetchAll()); if (stopped) return
    const kept = [...touched].map(k => { const c = COLLS.find(y => k.startsWith(y + '/'))!, id = k.slice(c.length + 1); return { c, id, x: rows[c].get(id) } })
    for (const c of COLLS) rows[c].clear()
    for (const x of seen) if (sane(x) && (x.proprio === uid || !mine(x.coll, x.id))) rows[x.coll]?.set(x.id, { o: x.proprio, d: { ...x.data, id: x.id } })
    got = (d.data as Got[]).filter(g => !mine('projects', g.projet.id))
    // Une fiche changée ici pendant la lecture garde sa version la plus récente
    for (const k of kept) if (k.x) rows[k.c].set(k.id, k.x); else rows[k.c].delete(k.id)
    for (const g of got) rows.projects.set(g.projet.id, { o: g.proprio, d: { ...g.projet, by: g.proprio_nom || g.proprio_email } as Project })
    ops.forEach(x => put(x[1])); ready = fresh = true; last = Date.now(); COLLS.forEach(emit)
  }
  const reload = (): Promise<void> => { if (reading) { wanted = true; return reading } return reading = read().catch(e => { if (!ready || e.code === 'ferme') subs.forEach(s => s.fail(e)) }).finally(() => { reading = null; if (wanted && !stopped) { wanted = false; reload() } }) }
  /** Relit une seule fiche : après un échec, ou quand quelqu'un d'autre l'a changée pendant mon écriture */
  async function again1(c: Coll, id: string, o: string) { const r = await db.from('fiches').select('proprio,coll,id,data').eq('proprio', o).eq('coll', c).eq('id', id); if (r.error) return false; if (queue.has(c + '/' + id)) return true; const x = r.data![0] as Row | undefined; if (x) rows[c].set(id, { o, d: { ...x.data, id } }); else if (rows[c].get(id)?.o === o) rows[c].delete(id); emit(c); return true }
  const turns = new Map<string, number>(), touched = new Set<string>(), missed = new Map<string, string>()
  /** Les écritures d'une même fiche partent l'une après l'autre */
  const inLine = <T,>(k: string, f: () => Promise<T>): Promise<T> => { const p = (queue.get(k) ?? Promise.resolve()).catch(() => {}).then(f); queue.set(k, p); p.finally(() => { if (queue.get(k) !== p) return; queue.delete(k); const o = missed.get(k); if (o) { missed.delete(k); const c = COLLS.find(y => k.startsWith(y + '/'))!; again1(c, k.slice(c.length + 1), o) } }).catch(() => {}); return p }
  const clean = (x: unknown) => JSON.parse(JSON.stringify(x))
  const local = (c: Coll, id: string, next: { o: string; d: any }, send: () => Promise<void>, op: Op) => {
    const was = rows[c].get(id), k = c + '/' + id, turn = (turns.get(k) ?? 0) + 1; turns.set(k, turn); rows[c].set(id, next); touched.add(k); emit(c)
    return inLine(k, async () => {
      if (waiting(c, id)) return park(op) // l'ordre des changements d'une fiche est gardé
      try { await send() } catch (e) {
        if (!LIVE.includes(c) && await cut(e)) return park(op)
        // Un autre changement suit : la fiche sera relue après lui, au lieu de le cacher
        if (turns.get(k) === turn) { if (was) rows[c].set(id, was); else rows[c].delete(id); emit(c) }
        missed.set(k, next.o); throw e
      }
    })
  }
  const insert = (o: string, c: Coll, id: string, d: any) => db.from('fiches').insert({ proprio: o, coll: c, id, data: d })
  const chan = db.channel(`yak-${uid}-${crypto.randomUUID().slice(0, 8)}`).on('postgres_changes', { event: '*', schema: 'public', table: 'fiches' }, (e: any) => {
    const x = (e.eventType === 'DELETE' ? e.old : e.new) as Row; if (!x?.coll || !rows[x.coll] || waiting(x.coll, x.id)) return; if (queue.has(x.coll + '/' + x.id)) { missed.set(x.coll + '/' + x.id, x.proprio); return }
    if (e.eventType === 'DELETE') { if (rows[x.coll].get(x.id)?.o === x.proprio) { rows[x.coll].delete(x.id); emit(x.coll) } return }
    if (!x.data) { reload(); return }; if (!sane(x) || x.proprio !== uid && mine(x.coll, x.id)) return; rows[x.coll].set(x.id, { o: x.proprio, d: { ...x.data, id: x.id } }); emit(x.coll)
  }).on('postgres_changes', { event: '*', schema: 'public', table: 'partages' }, () => { reload(); teamReload() }).subscribe(s => { if (s === 'SUBSCRIBED' && last && Date.now() - last > 3000) reload() })
  const back = () => { if (document.visibilityState === 'visible' && Date.now() - last > 60_000) { reload(); teamReload() } }
  document.addEventListener('visibilitychange', back); addEventListener('online', reload)

  // ---------- Équipe ----------
  let state: TeamState | null = null; const teamSubs = new Set<(s: TeamState) => void>()
  const member = (p: any): Member => ({ id: p.id ?? p.email, email: p.email, name: p.nom, role: p.role as Role, active: p.actif, modules: p.modules ?? undefined, maxProjects: p.max_projets ?? undefined, createdAt: p.cree, seenAt: p.vu ?? undefined, projects: p.projets, rows: p.fiches, shares: p.partages, pending: p.invite || undefined })
  async function readTeam() { const [me, s] = await Promise.all([db.rpc('bonjour'), db.rpc('mes_partages')]); bad(me); bad(s); state = { me: member(me.data), shares: (s.data as any[]).map((x): Share => ({ id: x.id, ownerId: x.proprio, ownerName: x.proprio_nom || x.proprio_email, ownerEmail: x.proprio_email, projectId: x.projet, projectName: x.projet_nom, email: x.email, memberId: x.membre ?? undefined, memberName: x.membre_nom || undefined, right: x.droit as Right, parts: x.rubriques as Rub[], until: x.jusqu_au ?? undefined, state: x.etat, createdAt: x.cree })) }; teamSubs.forEach(f => f(state!)) }
  function teamReload() { return readTeam().catch(() => {}) }
  const call = async (f: string, a: object = {}) => { const r = await db.rpc(f, a); bad(r); return r.data }
  const team: Team = {
    subscribe(f) { teamSubs.add(f); if (state) f(state); else teamReload(); return () => { teamSubs.delete(f) } },
    async share(x) { const r = await db.from('partages').insert({ proprio: uid, projet: x.projectId, email: x.email.trim().toLowerCase(), droit: x.right, rubriques: x.parts, jusqu_au: x.until ?? null }); if (r.error?.code === '23505') throw new Error('Ce dossier est déjà partagé avec cette adresse'); bad(r); await teamReload() },
    async setShare(id, x) { bad(await db.from('partages').update({ droit: x.right, rubriques: x.parts, jusqu_au: x.until ?? null }).eq('id', id)); await teamReload() },
    async unshare(id) { bad(await db.from('partages').delete().eq('id', id)); await Promise.all([teamReload(), reload()]) }, async answer(id, yes) { await call('repondre_partage', { p: id, oui: yes }); await Promise.all([teamReload(), reload()]) },
    async rename(name) { await call('mon_nom', { n: name }); await teamReload() }, async users() { return (await call('admin_utilisateurs') as any[]).map(member) },
    async invite(x) { await call('admin_inviter', { mail: x.email, n: x.name, r: x.role, m: x.modules ?? null, maxi: x.maxProjects ?? null }) }, async cancelInvite(email) { await call('admin_annuler_invitation', { mail: email }) },
    async setUser(id, x) { await call('admin_modifier', { u: id, n: x.name, r: x.role, a: x.active, m: x.modules ?? null, maxi: x.maxProjects ?? null }); await teamReload() },
    async activity(pid) { return (await call('activite', { pr: pid }) as any[]).map((x): Activity => ({ who: x.nom, coll: x.coll, title: x.titre, at: x.le })) },
    async log() { const [l, u] = [await db.from('journal_admin').select('*').order('le', { ascending: false }).limit(200), await db.from('profils').select('id,nom,email')]; bad(l); return (l.data as any[]).map((x): AdminLog => { const w = u.data?.find(p => p.id === x.qui); return { id: String(x.id), who: w?.nom || w?.email || 'Compte supprimé', what: x.quoi, target: x.cible ?? undefined, at: x.le } }) },
    async signup(mode) { return await call('admin_inscription', mode ? { mode } : {}) },
  }
  return {
    ...extra, team, pending: { subscribe(f) { waits.add(f); f(ops.length); return () => { waits.delete(f) } } },
    /** Envoie ce qui attend ; renvoie ce qui reste */ async settle() { await flush(); return ops.length },
    stop() { stopped = true; clearTimeout(snapTimer); clearTimeout(retry); document.removeEventListener('visibilitychange', back); removeEventListener('online', reload); db.removeChannel(chan) },
    subscribe(c, next, fail) { subs.set(c, { next, fail }); if (ready) emit(c); else if (subs.size === COLLS.length) warm().then(reload); return () => { subs.delete(c) } },
    async save(c, item) {
      const id = item.id, o = ownerOf(c, id, item), d = clean(item), known = rows[c].has(id)
      await local(c, id, { o, d }, () => sendSave(c, id, o, d, known), { k: 'save', c, id, o, d })
    },
    async patch(c, id, part) {
      const was = rows[c].get(id); if (!was) throw new Error('Cette fiche n’existe plus. Recharge la page.'); const d = clean({ ...was.d, ...part }), gone = Object.entries(part).filter(x => x[1] === undefined).map(x => x[0]), op: Op = { k: 'patch', c, id, o: was.o, d: clean(part), gone }
      await local(c, id, { o: was.o, d }, () => deliver(op), op)
    },
    async remove(items) {
      const old = items.flatMap(([c, id]) => { const x = rows[c].get(id); return x ? [{ c, id, x }] : [] }), sets = new Map<string, typeof old>(); for (const y of old) { const k = y.x.o + y.c; sets.set(k, [...sets.get(k) ?? [], y]) }
      for (const y of old) { rows[y.c].delete(y.id); touched.add(y.c + '/' + y.id) } new Set(old.map(y => y.c)).forEach(emit)
      const kept: typeof old = []; let err: unknown
      // Une écriture encore en route sur la même fiche passe d'abord
      await Promise.all(old.map(y => queue.get(y.c + '/' + y.id)?.catch(() => {})))
      for (const y of old.filter(y => waiting(y.c, y.id))) { await park({ k: 'remove', c: y.c, id: y.id, o: y.x.o }); const k = y.x.o + y.c; sets.set(k, sets.get(k)!.filter(z => z !== y)) }
      for (const l of sets.values()) for (let i = 0; i < l.length; i += 100) { const part = l.slice(i, i + 100); try { const r = await db.from('fiches').delete().eq('proprio', part[0].x.o).eq('coll', part[0].c).in('id', part.map(y => y.id)).select('id'); bad(r); const ok = new Set(r.data!.map(z => z.id)); if (part[0].x.o !== uid) kept.push(...part.filter(y => !ok.has(y.id))) } catch (e) { if (!LIVE.includes(part[0].c) && await cut(e)) for (const y of part) await park({ k: 'remove', c: y.c, id: y.id, o: y.x.o }); else { err = e; kept.push(...part) } } }
      if (kept.length) { for (const y of kept) rows[y.c].set(y.id, y.x); new Set(kept.map(y => y.c)).forEach(emit); throw err ?? new Error('Dans un dossier partagé, tu n’effaces que ce que tu as ajouté') }
    },
    async createVault(meta) { const r = await insert(uid, 'meta', 'vault', clean(meta)); if (r.error?.code === '23505') throw new Error('Un coffre existe déjà. Recharge la page pour l’ouvrir.'); bad(r); rows.meta.set('vault', { o: uid, d: meta }); emit('meta') },
    async rekey(meta, secrets, was) { bad(await db.rpc('changer_coffre', { m: clean(meta), secrets: clean(secrets), avant: was })); rows.meta.set('vault', { o: uid, d: meta }); secrets.forEach(s => rows.secrets.set(s.id, { o: uid, d: s })); emit('meta'); emit('secrets') },
    async publish(id, json) { bad(json === null ? await db.from('diffusion').delete().eq('proprio', uid).eq('id', id) : await db.from('diffusion').upsert({ id, proprio: uid, json, le: new Date().toISOString() }, { onConflict: 'proprio,id' })) },
    async upload(file) { const path = `${uid}/${crypto.randomUUID()}/${file.name.normalize('NFD').replace(/[^\w. -]/g, '_')}`, b = db.storage.from('documents'), r = await b.upload(path, file); bad(r); return { url: b.getPublicUrl(path).data.publicUrl, path } },
    async readFile(path) { const r = await db.storage.from('documents').download(path); bad(r); return r.data as Blob },
    async removeFile(path) { bad(await db.storage.from('documents').remove([path])) },
  }
}
