import { DOSSIER, LANCER } from '../lib/poste'
import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ExternalLink, Play, RefreshCw, Square } from 'lucide-react'
import { useApp } from '../ctx'
import { Card } from '../parts'
import { CatchErrors } from './Bugs'
import { ago } from '../lib/logic'
import { local, localToken, saveLocalToken, type LocalInfo, type LocalRun } from '../lib/local'
import { parseRepo } from '../lib/github'
import type { Project } from '../types'
import { Select } from '../select'

const at = (h: number) => new Date(Date.now() - h * 36e5).toISOString()
const DEMO = (): LocalInfo => ({ name: 'bearpop', version: '1.4.0', scripts: ['dev', 'build', 'test'], installed: true, run: null, stack: ['React 19', 'Vite 8', 'TypeScript 6', 'Stripe 18'], deps: 24, git: { branch: 'main', dirty: 3, ahead: 1, commits: [{ sha: 'a41f09c', msg: 'Exemple : corrige le panier sur mobile', by: 'yv', at: at(2) }] } })
export function LocalCard({ p, onEdit, onSettings }: { p: Project; onEdit(): void; onSettings(): void }) {
  const { demo, toast, patch, locals } = useApp(), svc = locals.find(x => x.id === p.id && x.url), [d, setD] = useState<LocalInfo | null>(demo && p.local ? DEMO() : null), [err, setErr] = useState(''), [busy, setBusy] = useState(false), [script, setScript] = useState(''), [log, setLog] = useState(false), alive = useRef(true), token = localToken()
  const load = async (quiet?: boolean) => { if (demo || !p.local || !token) return; if (!quiet) setBusy(true); try { const x = await local<LocalInfo>('info', { path: p.local }); if (alive.current) { setD(x); setErr('') } } catch (e) { if (alive.current) { setErr((e as Error).message); setD(null) } } finally { if (alive.current) setBusy(false) } }
  useEffect(() => { alive.current = true; load(); return () => { alive.current = false } }, [p.local])
  // Suit le démarrage tant que le projet tourne et que la page est visible
  useEffect(() => { if (!d?.run?.running) return; const i = setInterval(() => { if (!document.hidden) load(true) }, d.run.url ? 8000 : 1500); return () => clearInterval(i) }, [d?.run?.running, d?.run?.url])
  const cur = script || (d?.scripts.includes('start.sh') ? 'start.sh' : d?.scripts.includes('dev') ? 'dev' : d?.scripts.includes('start') ? 'start' : d?.scripts[0] ?? '')
  async function act(route: 'start' | 'stop') {
    if (demo) return toast('Le lancement marche dans ta version installée')
    setBusy(true)
    try { const g = parseRepo(p.repo), run = await local<LocalRun | null>(route === 'start' ? 'lancer' : 'stop', route === 'start' ? { id: p.id, name: p.name, path: p.local, script: cur || undefined, ...(g && { repo: g }) } : { path: p.local }); setD(x => x && { ...x, run }); setTimeout(() => load(true), 700) } catch (e) { setErr((e as Error).message) } finally { setBusy(false) }
  }
  const run = d?.run, go = run?.running && run.url && /^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(run.url) ? run.url : undefined
  return <Card title="Sur mon ordinateur" span={12} action={p.local && (token || demo) ? <button className="link" onClick={() => load()} disabled={busy}><RefreshCw size={16} />Actualiser</button> : undefined}>
    {!p.local ? <><p className="quiet">Donne le chemin du dossier, par exemple {DOSSIER}, pour lancer ce projet d’un clic.</p><button className="btn ghost" onClick={onEdit}>Indiquer le dossier</button></>
      : !token && !demo ? <><p className="quiet">Relie le lanceur local une fois sur cet ordinateur.</p><button className="btn ghost" onClick={onSettings}>Relier le lanceur</button></> : <>
        <p className="sbline"><code>{p.local}</code>{d && <span className={run?.running ? 'pill good' : 'pill'}>{run?.running ? go ? 'En marche' : 'Démarrage…' : run && run.code ? 'Arrêté sur une erreur' : 'Arrêté'}</span>}</p>
        {svc?.url && <p className="sbline"><span className={'pill ' + (svc.ok ? 'good' : 'bad')}>{svc.ok ? 'Service en marche' : 'Service arrêté'}</span>{svc.ok ? <a href={new URL(svc.url).origin} target="_blank" rel="noopener noreferrer">Ouvrir {new URL(svc.url).host}</a> : <span className="quiet">{new URL(svc.url).host} : {svc.why}</span>}</p>}
        {err && <p className="err" role="alert">{err}</p>}{!d && /introuvable/.test(err) && parseRepo(p.repo) && <button className="btn" disabled={busy} onClick={() => act('start')}><Play size={17} />Télécharger depuis GitHub et lancer</button>}
        {d && <><div className="btns">{run?.running ? <>{go && <a className="btn" href={go} target="_blank" rel="noopener noreferrer"><ExternalLink size={17} aria-hidden />Ouvrir {new URL(go).host}</a>}<button className="btn ghost" disabled={busy} onClick={() => act('stop')}><Square size={16} />Arrêter</button></> : <><button className="btn" disabled={busy || !cur} onClick={() => act('start')}><Play size={17} />Lancer le projet</button><Select aria-label="Script à lancer" className="slim" value={cur} onChange={e => setScript(e.target.value)}>{d.scripts.map(s => <option key={s}>{s}</option>)}</Select></>}{run && run.log.length > 0 && <button className="link" aria-expanded={log} onClick={() => setLog(!log)}>{log ? 'Masquer' : 'Voir'} le journal</button>}</div>
          {!d.installed && !run?.running && <p className="quiet">Dépendances absentes : YAK les installe au premier lancement.</p>}
          {log && run && <pre className="logbox" tabIndex={0}>{run.log.join('\n')}</pre>}
          {run && <CatchErrors p={p} log={run.log} />}
          {!!d.stack?.length && <p className="chips" style={{ marginTop: 12 }}>{d.stack.map(x => <span className="pill" key={x}>{x}</span>)}</p>}
          {d.git?.repo && !parseRepo(p.repo) && <p className="ask0"><span>Ce dossier est relié à <b>{d.git.repo}</b> sur GitHub.</span><button className="btn sm" onClick={() => patch('projects', p.id, { repo: d.git!.repo! }, `Dépôt ${d.git!.repo} relié`)}>Relier ce dépôt</button></p>}
          {!parseRepo(p.repo) && !!d.git?.commits.length && <ul className="mini">{d.git.commits.slice(0, 8).map(c => <li key={c.sha}><span className="grow">{c.msg}<small>{c.by}, {ago(c.at)}</small></span><code>{c.sha}</code></li>)}</ul>}
          <p className="quiet end">{[d.version && `Version ${d.version}`, d.git && `branche ${d.git.branch}`, d.git && (d.git.dirty ? `${d.git.dirty} fichier${d.git.dirty > 1 ? 's' : ''} modifié${d.git.dirty > 1 ? 's' : ''} non enregistré${d.git.dirty > 1 ? 's' : ''}` : 'tout est enregistré'), d.git?.ahead ? `${d.git.ahead} commit${d.git.ahead > 1 ? 's' : ''} à envoyer sur GitHub` : '', d.git?.commits[0] && `dernier commit ${ago(d.git.commits[0].at)}`].filter(Boolean).join(', ')}</p></>}</>}</Card>
}
export function LauncherSettings() {
  const { demo, toast } = useApp(), [t, setT] = useState(''), [ok, setOk] = useState(!!localToken()), [err, setErr] = useState('')
  async function submit(e: FormEvent) { e.preventDefault(); setErr(''); if (demo) return toast('Le lanceur marche dans ta version installée'); try { await local('ping', {}, t.trim()); saveLocalToken(t.trim()); setOk(true); setT(''); toast('Lanceur relié') } catch (x) { setErr((x as Error).message) } }
  return <section className="card set"><h2>Lanceur local</h2><p>Gratuit. Il démarre tes projets, lit tes boîtes mail, lit tes sites et relie ton serveur IA. Ouvre YAK avec « {LANCER} » : il se relie tout seul, sans code à copier.</p>
    {ok ? <div className="btns"><span className="pill good">Relié sur cet ordinateur</span><button className="link red" onClick={() => { saveLocalToken(''); setOk(false) }}>Oublier le code</button></div> : <form onSubmit={submit}><div className="with"><input aria-label="Code du lanceur" type="password" autoComplete="off" placeholder="Code du lanceur" value={t} onChange={e => setT(e.target.value)} /><button className="btn" disabled={!t.trim()}>Relier</button></div>{err && <small className="err" role="alert">{err}</small>}</form>}</section>
}
