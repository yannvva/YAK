import { lazy, Suspense, useState, type FormEvent } from 'react'
import { BarChart3, Server } from 'lucide-react'
import { useApp } from './ctx'
import { Card } from './parts'
import { Modal } from './ui'
import { seal, unseal } from './lib/vault'
import { local, localToken } from './lib/local'
import { audience, GOOGLE, HUBS, plain, searches, siteFor, sitesOf, type Get, type HubId } from './lib/hub'
import { ago, hostOf } from './lib/logic'
import type { Hub, Project } from './types'

/** Lecture directe ; si le navigateur est bloqué, le lanceur prend le relais */
export const reach = (name: string): Get => async (url, token, body) => { try { return await plain(name)(url, token, body) } catch (e) { if ((e as Error).message !== 'bloque') throw e; if (!localToken() || body) throw new Error(`${name} ne répond pas au navigateur. Relie le lanceur local pour passer par lui.`); return local('api', { url, token }) } }
let google: { v: string; at: number } | null = null
export function useHub() {
  const { data, store, vault, patch, toast, demo } = useApp(), [busy, setBusy] = useState(false), linked = (Object.keys(HUBS) as HubId[]).filter(k => data.secrets.some(s => s.id === 'cx-' + k)), hasGoogle = data.sync.some(s => s.hub?.stats || s.hub?.search)
  /** Relit tout : hébergement par jeton, audience et recherche par ton compte Google */
  async function run(o: { host?: boolean; google?: boolean; /** sans message */ quiet?: boolean }) {
    if (demo) return toast('Les connexions marchent dans ta version installée'); setBusy(true); const got = new Map<string, Partial<Hub>>(), bad: string[] = [], ps = data.projects.filter(p => p.url || p.repo), put = (id: string, x: Partial<Hub>) => got.set(id, { ...got.get(id), ...x })
    try {
      if (o.host && vault) for (const k of linked) try { const l = await sitesOf(k, (await unseal(vault, data.secrets.find(s => s.id === 'cx-' + k)!)).password, reach(HUBS[k].name)); for (const p of ps) { const s = siteFor(p, l); if (s) put(p.id, { host: { service: HUBS[k].name, name: s.name, admin: s.admin, state: s.state, at: s.at, repo: s.repo } }) } } catch (e) { bad.push((e as Error).message === 'expired' ? `Le jeton ${HUBS[k].name} a expiré` : (e as Error).message) }
      if (o.google) {
        if (!store.google) throw new Error('Connexion Google absente'); if (!google || Date.now() - google.at > 50 * 60_000) google = { v: await store.google(GOOGLE), at: Date.now() }
        const hosts = [...new Set(ps.map(p => hostOf(p.url)).filter(Boolean))], [a, s] = await Promise.allSettled([audience(google.v, hosts, plain('Google Analytics')), searches(google.v, hosts, plain('Search Console'))])
        for (const p of ps) { const h = hostOf(p.url), x = a.status === 'fulfilled' ? a.value.get(h) : undefined, y = s.status === 'fulfilled' ? s.value.get(h) : undefined; if (x) put(p.id, { stats: x }); if (y) put(p.id, { search: y }) }
        for (const r of [a, s]) if (r.status === 'rejected') { const m = (r.reason as Error).message; if (m === 'expired') google = null; bad.push(m === 'bloque' ? 'Google ne répond pas' : m === 'expired' ? 'L’accès Google a expiré, recommence' : m) }
      }
      const at = new Date().toISOString()
      for (const [id, x] of got) { const old = data.sync.find(s => s.id === 'hb-' + id)?.hub, p = data.projects.find(q => q.id === id)!; await store.save('sync', { id: 'hb-' + id, projectId: id, at, hub: { ...old, ...x } }); const fill: Partial<Project> = { ...(x.host && !p.host && { host: x.host.service }), ...(x.host?.repo && !p.repo && { repo: x.host.repo }) }; if (Object.keys(fill).length) patch('projects', id, fill) }
      if (o.quiet) { if (bad[0]) throw new Error(bad[0]); return }
      toast(bad[0] ?? (got.size ? `${got.size} projet${got.size > 1 ? 's' : ''} mis à jour` : 'Aucun site ne correspond à tes projets : vérifie leur adresse'), !!bad.length || !got.size)
    } catch (e) { if (o.quiet) throw e; const c = (e as { code?: string }).code ?? ''; if (!/popup-closed|cancelled/.test(c)) toast(`Lecture impossible : ${c || (e as Error).message}`, true) } finally { setBusy(false) }
  }
  return { busy, linked, hasGoogle, run }
}
/** Relie un hébergeur : un jeton à coller, vérifié avant d'être gardé */
const KeyDoor = lazy(() => import('./pages/KeyDoor').then(m => ({ default: m.KeyDoor })))
export function HubForm({ id, start = '', onClose }: { id: HubId; start?: string; onClose(): void }) {
  const { vault, save, toast, demo } = useApp(), [v, setV] = useState(start), [err, setErr] = useState(''), [busy, setBusy] = useState(false), x = HUBS[id]
  async function submit(e: FormEvent) { e.preventDefault(); if (demo) return setErr('Les connexions marchent dans ta version installée'); if (!vault) return setErr('Le coffre s’est refermé'); setErr(''); setBusy(true); try { const l = await sitesOf(id, v.trim(), reach(x.name)); save('secrets', { id: 'cx-' + id, type: 'api', label: 'Connexion ' + x.name, ...await seal(vault, 'cx-' + id, { password: v.trim() }), createdAt: new Date().toISOString() }); toast(`${x.name} relié, ${l.length} site${l.length > 1 ? 's' : ''} trouvé${l.length > 1 ? 's' : ''}`); onClose() } catch (y) { setErr((y as Error).message === 'expired' ? 'Jeton refusé. Vérifie que tu l’as copié en entier.' : (y as Error).message) } finally { setBusy(false) } }
  return <Modal icon={Server} title={'Relier ' + x.name} sub={x.does} onClose={onClose}><form onSubmit={submit} noValidate><Suspense fallback={null}><KeyDoor host={id === 'netlify' ? 'netlify.com' : 'vercel.com'} name={x.name} page={x.page} match={id === 'netlify' ? /^nf\w_\w{20,}$/ : /^(vc[a-z]_[A-Za-z0-9]{20,}|[A-Za-z0-9]{24})$/} onKey={setV} /></Suspense><ol className="steps"><li>{x.how}</li><li>Colle-le ici : il est chiffré dans ton coffre et YAK ne fait que lire.</li></ol><div className="field"><label htmlFor="hbt">Jeton {x.name}</label><input id="hbt" type="password" className="pw" autoFocus autoComplete="off" value={v} onChange={e => { setV(e.target.value); setErr('') }} /></div>{err && <p className="err" role="alert">{err}</p>}<footer><button type="button" className="btn ghost" onClick={onClose}>Annuler</button><button className="btn" disabled={!v.trim() || busy}>{busy ? 'Vérification…' : 'Relier'}</button></footer></form></Modal>
}
/** Hébergement, visites et recherches d'un projet */
export function HubCard({ p }: { p: Project }) {
  const { data, go } = useApp(), s = data.sync.find(x => x.id === 'hb-' + p.id), h = s?.hub, nb = (n: number) => n.toLocaleString('fr-FR'), d = h?.stats?.before ? Math.round((h.stats.users / h.stats.before - 1) * 100) : null
  return <Card title="Hébergement et audience" span={12} action={<button className="link" onClick={() => go('connexions')}>Connexions</button>}>{!h ? <p className="quiet">Relie Netlify, Vercel ou Google Analytics une fois dans Réglages : les chiffres de ce site arrivent ici tout seuls.</p> : <><div className="metrics">{h.host && <div><span>{h.host.service}</span><b>{h.host.state}</b><small>{h.host.at ? `mis en ligne ${ago(h.host.at)}` : h.host.name}</small></div>}{h.stats && <><div><span>Visiteurs, 28 jours</span><b>{nb(h.stats.users)}</b><small>{d === null ? 'pas de période d’avant' : `${d > 0 ? '+' : ''}${d} %`}</small></div><div><span>Pages vues</span><b>{nb(h.stats.views)}</b></div></>}{h.search && <><div><span>Clics Google</span><b>{nb(h.search.clicks)}</b><small>{nb(h.search.shown)} affichages</small></div></>}</div>{!!h.search?.top.length && <p className="miss"><b><BarChart3 size={15} aria-hidden />Recherches qui amènent du monde</b>{h.search.top.map(t => `${t.q} (${t.clicks})`).join(', ')}</p>}<p className="quiet end">Lu {ago(s!.at)}{h.host && <>, <a href={h.host.admin} target="_blank" rel="noopener noreferrer">ouvrir {h.host.service}</a></>}{h.stats && <>, <a href={h.stats.url} target="_blank" rel="noopener noreferrer">ouvrir Analytics</a></>}</p></>}</Card>
}
