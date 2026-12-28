import { useState, type FormEvent } from 'react'
import { BarChart3, ExternalLink, RefreshCw, Server } from 'lucide-react'
import { useApp } from './ctx'
import { Card } from './parts'
import { Confirm, Modal } from './ui'
import { UnlockModal } from './pages/Vault'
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
  async function run(o: { host?: boolean; google?: boolean }) {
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
      toast(bad[0] ?? (got.size ? `${got.size} projet${got.size > 1 ? 's' : ''} mis à jour` : 'Aucun site ne correspond à tes projets : vérifie leur adresse'), !!bad.length || !got.size)
    } catch (e) { const c = (e as { code?: string }).code ?? ''; if (!/popup-closed|cancelled/.test(c)) toast(`Lecture impossible : ${c || (e as Error).message}`, true) } finally { setBusy(false) }
  }
  return { busy, linked, hasGoogle, run }
}
/** Lignes de Réglages : une connexion, tous les projets */
export function HubSettings() {
  const { data, vault, save, remove, toast, demo } = useApp(), h = useHub(), [form, setForm] = useState<HubId | null>(null), [v, setV] = useState(''), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [off, setOff] = useState<HubId | null>(null), n = (k: string) => data.sync.filter(s => s.hub?.host?.service === k).length
  async function submit(e: FormEvent) { e.preventDefault(); if (!form || !vault) return; setErr(''); setBusy(true); try { const l = await sitesOf(form, v.trim(), reach(HUBS[form].name)); save('secrets', { id: 'cx-' + form, type: 'api', label: 'Connexion ' + HUBS[form].name, ...await seal(vault, 'cx-' + form, { password: v.trim() }), createdAt: new Date().toISOString() }); toast(`${HUBS[form].name} relié, ${l.length} site${l.length > 1 ? 's' : ''} trouvé${l.length > 1 ? 's' : ''}`); setForm(null); setV('') } catch (x) { setErr((x as Error).message === 'expired' ? 'Jeton refusé. Vérifie que tu l’as copié en entier.' : (x as Error).message) } finally { setBusy(false) } }
  const open = (k: HubId) => demo ? toast('Les connexions marchent dans ta version installée') : (setErr(''), setForm(k))
  return <section className="card set"><h2>Hébergement et audience</h2><p>Relie ton compte une fois. YAK retrouve seul quel site va avec quel dossier, puis remplit l’hébergeur, le dépôt, les mises en ligne et les visites.</p>
    {(Object.keys(HUBS) as HubId[]).map(k => { const on = h.linked.includes(k); return <div className="conn" key={k}><div><b>{HUBS[k].name}</b><small>{on ? `Relié. ${n(HUBS[k].name)} projet${n(HUBS[k].name) > 1 ? 's' : ''} reconnu${n(HUBS[k].name) > 1 ? 's' : ''}.` : HUBS[k].does}</small></div>{on ? <span className="btns"><button className="btn ghost" onClick={() => open(k)}>Changer</button><button className="link red" onClick={() => setOff(k)}>Déconnecter</button></span> : <button className="btn" onClick={() => open(k)}>Relier</button>}</div> })}
    <div className="conn"><div><b>Google Analytics et Search Console</b><small>{h.hasGoogle ? 'Relié. Relis quand tu veux des chiffres frais.' : 'Visites, pages vues, clics et recherches Google, avec ton compte Google.'}</small></div><button className="btn ghost" disabled={h.busy} onClick={() => h.run({ google: true })}>{h.busy ? 'Lecture…' : h.hasGoogle ? 'Relire' : 'Relier'}</button></div>
    {h.linked.length > 0 && <button className="btn" disabled={h.busy} onClick={() => vault ? h.run({ host: true }) : toast('Ouvre d’abord le coffre', true)}><RefreshCw size={16} />{h.busy ? 'Lecture…' : 'Tout relire'}</button>}
    {form && (vault ? <Modal icon={Server} title={'Relier ' + HUBS[form].name} sub={HUBS[form].does} onClose={() => setForm(null)}><form onSubmit={submit} noValidate><ol className="steps"><li><a className="link" href={HUBS[form].page} target="_blank" rel="noopener noreferrer">Ouvre la page des jetons <ExternalLink size={15} aria-hidden /></a></li><li>{HUBS[form].how}</li><li>Colle-le ici : il est chiffré dans ton coffre et YAK ne fait que lire.</li></ol><div className="field"><label htmlFor="hbt">Jeton</label><input id="hbt" type="password" autoComplete="off" value={v} onChange={e => setV(e.target.value)} /></div>{err && <p className="err" role="alert">{err}</p>}<footer><button type="button" className="btn ghost" onClick={() => setForm(null)}>Annuler</button><button className="btn" disabled={!v.trim() || busy}>{busy ? 'Vérification…' : 'Relier'}</button></footer></form></Modal> : <UnlockModal onClose={() => { if (!vault && !data.meta.length) setForm(null) }} />)}
    {off && <Confirm title="Déconnecter ?" text={`YAK oublie le jeton. Supprime-le aussi chez ${HUBS[off].name}.`} action="Déconnecter" onYes={() => remove([['secrets', 'cx-' + off]], 'Déconnecté')} onClose={() => setOff(null)} />}</section>
}
/** Hébergement, visites et recherches d'un projet */
export function HubCard({ p }: { p: Project }) {
  const { data, go } = useApp(), s = data.sync.find(x => x.id === 'hb-' + p.id), h = s?.hub, nb = (n: number) => n.toLocaleString('fr-FR'), d = h?.stats?.before ? Math.round((h.stats.users / h.stats.before - 1) * 100) : null
  return <Card title="Hébergement et audience" span={12} action={<button className="link" onClick={() => go('reglages/connexions')}>Connexions</button>}>{!h ? <p className="quiet">Relie Netlify, Vercel ou Google Analytics une fois dans Réglages : les chiffres de ce site arrivent ici tout seuls.</p> : <><div className="metrics">{h.host && <div><span>{h.host.service}</span><b>{h.host.state}</b><small>{h.host.at ? `mis en ligne ${ago(h.host.at)}` : h.host.name}</small></div>}{h.stats && <><div><span>Visiteurs, 28 jours</span><b>{nb(h.stats.users)}</b><small>{d === null ? 'pas de période d’avant' : `${d > 0 ? '+' : ''}${d} %`}</small></div><div><span>Pages vues</span><b>{nb(h.stats.views)}</b></div></>}{h.search && <><div><span>Clics Google</span><b>{nb(h.search.clicks)}</b><small>{nb(h.search.shown)} affichages</small></div></>}</div>{!!h.search?.top.length && <p className="miss"><b><BarChart3 size={15} aria-hidden />Recherches qui amènent du monde</b>{h.search.top.map(t => `${t.q} (${t.clicks})`).join(', ')}</p>}<p className="quiet end">Lu {ago(s!.at)}{h.host && <>, <a href={h.host.admin} target="_blank" rel="noopener noreferrer">ouvrir {h.host.service}</a></>}{h.stats && <>, <a href={h.stats.url} target="_blank" rel="noopener noreferrer">ouvrir Analytics</a></>}</p></>}</Card>
}
