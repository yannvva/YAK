// Le veilleur : il teste tes sites tant que YAK tourne sur cet ordinateur, même quand aucune page n'est ouverte.
// Il garde seulement les adresses suivies et leurs résultats, dans un fichier de ton dossier personnel. Jamais un mot de passe.
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { notice, record, sameSlow } from '../commun/record.js'
import { evolve, suspects } from '../commun/audit.js'

const DAY = 864e5, str = (v, n) => typeof v === 'string' ? v.slice(0, n) : undefined
const dayOf = d => d.toLocaleDateString('sv-SE')
/** Jours restants où prévenir, une seule fois chacun */
const STEPS = { domainExpires: [30, 15, 7, 3, 1, 0], sslExpires: [10, 3, 1, 0] }
const site = s => ({ id: str(s?.id, 80), name: str(s?.name, 120) ?? '', url: str(s?.url, 500), maint: str(s?.maint, 40), watch: (Array.isArray(s?.watch) ? s.watch : []).slice(0, 10).map(w => ({ url: str(w?.url, 500), text: str(w?.text, 300) })).filter(w => w.url) })
/** Projet de cet ordinateur : son dossier et, s'il tourne en service, son adresse locale */
const place = s => ({ id: str(s?.id, 80), name: str(s?.name, 120) ?? '', path: str(s?.path, 500), url: str(s?.url, 300), maint: str(s?.maint, 40) })

export function watcher({ file, check, audit, tell = () => {}, online = async () => true, now = () => new Date(), every = 15 * 60_000, quick = 2 * 60_000, near = 5 * 60_000, home, look, running = () => null, auto }) {
  let st = { sites: [], checks: {}, places: [], locals: {}, told: {}, notify: false }, timer, line = Promise.resolve()
  try { const j = JSON.parse(readFileSync(file, 'utf8')); if (Array.isArray(j.sites) && j.checks) st = { ...st, ...j, told: j.told ?? {} } } catch { /* première fois */ }
  // Écrit à côté puis remplace : une coupure de courant ne laisse pas un fichier à moitié écrit
  const keep = () => { try { writeFileSync(file + '.tmp', JSON.stringify(st), { mode: 0o600 }); renameSync(file + '.tmp', file) } catch (e) { console.error('Surveillance non enregistrée : ' + e.message) } }
  const queue = f => { const r = line.then(f); line = r.catch(() => {}); return r }, say = t => { if (st.notify) tell(t) }
  const mine = s => { const c = st.checks[s.id]; return c?.url === s.url ? c : undefined }
  const warn = (s, c) => { for (const [k, l] of Object.entries(STEPS)) { const v = c[k]; if (!v) continue; const n = Math.ceil((Date.parse(v.slice(0, 10)) - Date.parse(dayOf(now()))) / DAY), key = `${s.id}.${k}.${v.slice(0, 10)}`, step = l.filter(x => n <= x).at(-1); if (step === undefined || (st.told[key] ?? 99) <= step) continue; st.told = Object.fromEntries([...Object.entries(st.told).filter(([x]) => !x.startsWith(`${s.id}.${k}.`)), [key, step]]); say(`${s.name} : le ${k === 'sslExpires' ? 'certificat' : 'nom de domaine'} ${n < 0 ? 'a expiré' : n === 0 ? 'expire aujourd’hui' : `expire dans ${n} jour${n > 1 ? 's' : ''}`}`) } }

  /** Teste ces sites et range le résultat. Rend faux si l'ordinateur n'est pas relié à Internet. */
  async function pass(l, hand) {
    const res = await Promise.all(l.map(async s => { const was = mine(s), slow = !was?.slowAt || was.registrar === undefined || +now() - Date.parse(was.slowAt) > (was.domainExpires ? DAY : 36e5); return { s, was, slow, r: await check({ url: s.url, watch: s.watch, slow }).catch(e => ({ ok: false, error: e.message, pages: [] })) } }))
    // Tout échoue : avant d'accuser les sites, on vérifie la connexion de cet ordinateur
    if (res.length && res.every(x => !x.r.ok) && !await online()) return false
    const net = sameSlow(res.filter(x => x.r.ok).map(x => ({ c: x.was, ms: x.r.ms })))
    for (const { s, was, slow, r } of res) {
      const d = now(), at = d.toISOString(), base = { id: s.id, url: s.url, ok: r.ok, status: r.status ?? undefined, ms: r.ms ?? undefined, error: r.error ?? undefined, pages: r.pages, time: r.time, sslExpires: r.ssl ?? was?.sslExpires ?? null, domainExpires: r.dom ?? was?.domainExpires ?? null, registrar: r.registrar ?? was?.registrar ?? null, slowAt: slow ? at : was.slowAt, checkedAt: at, real: true, ...(was?.audit && { audit: was.audit }) }
      // Pendant une panne, le site est revu toutes les deux minutes : ces tests de plus ne faussent pas la disponibilité
      if (!hand && was && !was.ok && !r.ok && +d - Date.parse(was.hist?.at(-1)?.at ?? 0) < every - 30_000) { st.checks[s.id] = { ...was, error: base.error, checkedAt: at }; continue }
      const { opened, closed, ...mem } = record(was, { ok: r.ok, net, ms: r.ms, error: r.error ?? 'Pas de réponse', pages: r.ok ? r.pages : undefined }, at, { day: dayOf(d), hour: d.getHours(), quiet: (s.maint ?? '') > at })
      st.checks[s.id] = { ...base, ...mem }; for (const x of [...opened, ...closed]) say(notice(s.name, x)); warn(s, base)
    }
    keep(); return true
  }
  async function diagnose(s) {
    const was = mine(s)?.audit, a = evolve(was, await audit(s.url, { again: suspects(was), now: now() })); const c = mine(s)
    st.checks[s.id] = c ? { ...c, audit: a } : { id: s.id, url: s.url, ok: true, checkedAt: a.at, real: true, audit: a }; keep()
    const neuf = a.items.filter(x => x.n && x.l === 'bad'); if (was && neuf.length) say(`${s.name} : ${neuf[0].t}${neuf.length > 1 ? `, et ${neuf.length - 1} autre${neuf.length > 2 ? 's' : ''}` : ''}`); return a
  }
  /** Un projet local : le dossier est là, son travail est enregistré, son service répond */
  async function visit(s) {
    const was = st.locals[s.id]?.path === s.path && st.locals[s.id]?.url === s.url ? st.locals[s.id] : undefined, d = now(), at = d.toISOString(), out = { id: s.id, path: s.path, url: s.url, at, found: true }
    try { const i = await look(s.path); Object.assign(out, { stack: i.stack, scripts: i.scripts, git: i.git && { branch: i.git.branch, dirty: i.git.dirty, ahead: i.git.ahead, last: i.git.commits[0]?.at, msg: i.git.commits[0]?.msg } }) } catch (e) { out.found = false; out.error = e.message }
    const r0 = running(s.path); if (r0) { out.run = { on: r0.running, url: r0.url, step: r0.step, code: r0.code, log: r0.log, file: r0.file }; if (r0.running && r0.url) out.live = (await home(r0.url)).ok }
    if (s.url) { const r = await home(s.url), { opened, closed, ...mem } = record(was, { ok: r.ok, ms: r.ms, error: r.error }, at, { day: dayOf(d), hour: d.getHours(), quiet: (s.maint ?? '') > at }); Object.assign(out, mem, { ok: r.ok, ms: r.ms, why: r.error }); for (const x of [...opened, ...closed]) if (was && x.kind === 'panne') say(x.end ? `${s.name} : le service local répond de nouveau` : `${s.name} : le service local ne répond plus`) }
    st.locals[s.id] = out
  }
  const around = l => Promise.all(l.map(s => visit(s).catch(() => {}))).then(() => { if (l.length) keep() })
  const age = s => { const c = mine(s); return c ? +now() - Date.parse(c.checkedAt) : Infinity }
  /** Un tour : les sites à revoir, puis au plus un diagnostic, pour rester discret */
  const turn = () => queue(async () => {
    await around(st.places.filter(s => { const c = st.locals[s.id]; return !c || c.path !== s.path || c.url !== s.url || +now() - Date.parse(c.at) >= near - 5000 }))
    const due = st.sites.filter(s => age(s) >= (mine(s)?.ok === false ? quick : every) - 5000); if (due.length && !await pass(due)) return
    const s = st.sites.find(s => { const c = mine(s); return c?.ok && (!c.audit || +now() - Date.parse(c.audit.at) > DAY) && !(s.failed > +now() - 36e5) }); if (s) try { await diagnose(s) } catch { s.failed = +now() }
  })
  const start = () => { if (timer) return; timer = setInterval(() => void turn().catch(() => {}), 60_000); timer.unref?.(); void turn().catch(() => {}) }
  return {
    turn, start, say, stop() { clearInterval(timer); timer = undefined }, get sites() { return [...st.sites, ...st.places] },
    /** La page donne ses sites et son historique, et reçoit l'état complet. test : sites à tester tout de suite. */
    async sync({ sites, places, seed, notify, test, startup }) {
      if (Array.isArray(places)) { const l = places.slice(0, 50).map(place).filter(s => s.id && s.path), neuf = JSON.stringify(l) !== JSON.stringify(st.places); if (neuf) { st.places = l; st.locals = Object.fromEntries(Object.entries(st.locals).filter(([id]) => l.some(s => s.id === id))); keep(); await around(l.filter(s => st.locals[s.id]?.path !== s.path || st.locals[s.id]?.url !== s.url)) } }
      if (Array.isArray(sites)) {
        const l = sites.slice(0, 50).map(site).filter(s => s.id && s.url); if (JSON.stringify(l) !== JSON.stringify(st.sites.map(site))) st.sites = l
        // L'historique déjà connu de la page est repris, une seule fois
        for (const c of Array.isArray(seed) ? seed.slice(0, 50) : []) { const s = st.sites.find(x => x.id === c?.id); if (s && c.url === s.url && !mine(s) && Array.isArray(c.hist)) st.checks[s.id] = c }
        for (const [id, c] of Object.entries(st.checks)) if (!st.sites.some(s => s.id === id) && +now() - Date.parse(c.checkedAt) > 90 * DAY) delete st.checks[id]
        keep()
      }
      if (typeof notify === 'boolean' && notify !== st.notify) { st.notify = notify; keep(); if (notify) tell('Alertes activées : ce Mac te prévient si un site tombe en panne.') }
      if (typeof startup === 'boolean' && auto) auto.set(startup)
      if (Array.isArray(test)) await around(st.places.filter(s => test.includes(s.id)))
      let offline = false; if (Array.isArray(test)) { const l = st.sites.filter(s => test.includes(s.id)); if (l.length) offline = !await queue(() => pass(l, true)) }
      start(); return { checks: st.sites.flatMap(s => mine(s) ?? []), locals: st.places.flatMap(s => st.locals[s.id] ?? []), notify: st.notify, startup: auto ? auto.on() : null, offline }
    },
    diagnose: id => { const s = st.sites.find(x => x.id === id); if (!s) throw new Error('Ce site n’est pas suivi'); return queue(() => diagnose(s)) },
  }
}

const xml = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
/** Démarrage avec la session du Mac : un fichier que macOS lit à l'ouverture, retiré d'un clic. Effet à la prochaine ouverture de session. */
export function startup({ home, root }) {
  const file = join(home, 'Library', 'LaunchAgents', 'fr.yak.poste.plist'), run = join(root, 'lancer-yak.command')
  return { file, on: () => { try { return readFileSync(file, 'utf8').includes(`<string>${xml(run)}</string>`) } catch { return false } }, set(v) {
    if (!v) return rmSync(file, { force: true }); if (!existsSync(run)) throw new Error('Il manque « lancer-yak.command » dans le dossier de YAK'); mkdirSync(dirname(file), { recursive: true })
    writeFileSync(file, `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>Label</key><string>fr.yak.poste</string>
<key>ProgramArguments</key><array><string>/bin/bash</string><string>${xml(run)}</string></array>
<key>EnvironmentVariables</key><dict><key>YAK_SANS_NAVIGATEUR</key><string>1</string></dict>
<key>RunAtLoad</key><true/>
<key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
<key>ThrottleInterval</key><integer>60</integer>
<key>StandardOutPath</key><string>${xml(join(home, 'Library', 'Logs', 'YAK.log'))}</string>
<key>StandardErrorPath</key><string>${xml(join(home, 'Library', 'Logs', 'YAK.log'))}</string>
</dict></plist>
`) } }
}
