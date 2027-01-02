import { LANCER } from '../lib/poste'
import { useEffect, useId, useRef, useState, type FormEvent } from 'react'
import { Search, AtSign, CalendarPlus, Check, CircleCheck, Copy, ExternalLink, Megaphone, Minus, RefreshCw, TriangleAlert } from 'lucide-react'
import { newId, useApp } from '../ctx'
import { AppIcon, ServiceIcon } from '../parts'
import { day, Modal, ProjectSelect, when } from '../ui'
import { LIMIT, plan, POST_AT, published, type Account } from '../lib/social'
import { hostOf, safeUrl, today } from '../lib/logic'
import { redact } from '../lib/clean'
import { localToken } from '../lib/local'
import { pageText, readPage, searchWeb, webOn } from '../lib/web'
import { askFor, CHANGES, hitsOf, queriesFor, readDraft, worthSearch, type Brief, type Draft, type Source } from '../lib/post'
import { UnlockModal } from './Unlock'
import { agentsOf } from '../lib/presets'
import { NETS, STATES, type Agent, type Item } from '../types'
import { useCopy } from '../bits'
import { Select } from '../select'
import { useAsk } from '../ask'

export const NetLogo = ({ net, size = 22 }: { net: string; size?: number }) => <ServiceIcon host={NETS[net] ? new URL(NETS[net][1]).hostname : undefined} icon={AtSign} size={size} />
type Step = { k: string; t: string; s: 'cours' | 'ok' | 'alerte' | 'passe'; n?: string }
const STEP = { cours: RefreshCw, ok: CircleCheck, alerte: TriangleAlert, passe: Minus }
const SEEN = new Map<string, Source[]>()
/** Préparer une publication : YAK cherche le sujet sur Internet, lit les pages, puis écrit trois versions avec leurs sources */
export function PostForm({ item, preset, nets, onClose }: { item?: Item; preset?: Partial<Item>; /** réseaux suivis par projet */ nets(pid?: string): string[]; onClose(): void }) {
  const { data, save, project, vault, demo } = useApp(), id = useId(), base = agentsOf(data).find(a => a.id === 'a-web') ?? agentsOf(data)[0], ag: Agent = { ...base, name: 'Rédacteur', job: 'responsable éditorial, qui vérifie ses informations avant d’écrire', instructions: 'Tu écris des publications précises, utiles et agréables à lire, à partir de faits vérifiés. Tu suis à la lettre le format demandé.' }, ia = useAsk(ag)
  const first = { title: '', body: '', start: '', url: '', state: 'prepa', nets: [] as string[], projectId: '', note: '', ...Object.fromEntries(Object.entries({ ...preset, ...item }).filter(x => x[1] !== undefined)) } as { title: string; body: string; start: string; url: string; state: string; nets: string[]; projectId: string; note: string }
  const [v, setV] = useState({ ...first, nets: first.nets.length ? first.nets : nets(first.projectId || undefined) }), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [steps, setSteps] = useState<Step[]>([]), [src, setSrc] = useState<Source[]>(() => (item?.srcs ?? []).map((s, i) => ({ n: i + 1, ...s, text: '', state: 'lu' }))), [off, setOff] = useState<string[]>([]), [out, setOut] = useState<Draft | null>(null), [want, setWant] = useState(''), [ask, setAsk] = useState(false)
  const set = (x: Partial<typeof v>) => setV(o => ({ ...o, ...x })), have = nets(v.projectId || undefined), list = [...new Set([...have, ...v.nets])], max = Math.min(...v.nets.map(n => LIMIT[n] ?? 5000), 63206), over = v.body.length > max, live = useRef(true), topic = useRef(''), net = webOn() && !!localToken() && !demo, kept = src.filter(s => !off.includes(s.url))
  useEffect(() => { live.current = true; return () => { live.current = false } }, [])
  const step = (k: string, t: string, s: Step['s'], n?: string) => live.current && setSteps(l => l.some(x => x.k === k) ? l.map(x => x.k === k ? { k, t, s, n } : x) : [...l, { k, t, s, n }])
  /** Cherche dès que le sujet est écrit : gratuit, sans IA, et seuls les mots du sujet partent */
  async function find(t = v.title.trim()): Promise<Source[]> {
    if (!net) { step('web', 'Recherche sur Internet', 'passe', demo ? 'Marche dans ta version installée' : !webOn() ? 'Coupée dans Connexions' : 'Ouvre YAK avec ' + LANCER + ''); return [] }
    if (topic.current === t && src.length) return src; topic.current = t; setSrc([]); setOff([]); setSteps([]); const old = SEEN.get(t); if (old) { setSrc(old); step('web', 'Recherche sur Internet', 'ok', `${old.length} pages`); return old }
    step('web', 'Recherche sur Internet', 'cours')
    const r = await Promise.allSettled(queriesFor(redact(t)).map(searchWeb)), raw = r.flatMap(x => x.status === 'fulfilled' ? [x.value] : []); if (topic.current !== t) return []
    if (!raw.length) { topic.current = ''; step('web', 'Recherche sur Internet', 'alerte', (r[0] as PromiseRejectedResult).reason?.message ?? 'Recherche impossible'); return [] }
    const l = hitsOf(raw.join('\n\n')).slice(0, 8).map((s, i) => ({ ...s, n: i + 1 })); if (l.length) SEEN.set(t, l); if (live.current) setSrc(l); step('web', 'Recherche sur Internet', l.length ? 'ok' : 'alerte', l.length ? `${l.length} pages sur le sujet` : 'Aucune page trouvée : précise le sujet'); return l
  }
  /** Lit en entier les meilleures pages ; une page refusée garde son extrait */
  async function read(l: Source[]): Promise<Source[]> {
    const own = safeUrl(v.url), all = own && !l.some(s => s.url === own) ? [{ n: l.length + 1, url: own, title: hostOf(own), text: '', state: 'trouve' as const }, ...l] : l, todo = all.filter(s => s.state === 'trouve').slice(0, 5); if (!todo.length || !net) return all
    step('lire', 'Lecture des pages', 'cours', `0 sur ${todo.length}`); let n = 0, ok = 0
    const done = new Map(await Promise.all(todo.map(async (s): Promise<[string, Source]> => { let x: Source; try { const p = await readPage(s.url); x = { ...s, title: p.title || s.title, text: pageText(p, 5000), state: 'lu' }; ok++ } catch { x = { ...s, state: 'extrait' } } n++; step('lire', 'Lecture des pages', 'cours', `${n} sur ${todo.length}`); return [s.url, x] })))
    const r = all.map(s => done.get(s.url) ?? s).filter(s => s.text); step('lire', 'Lecture des pages', ok ? 'ok' : 'alerte', ok ? `${ok} lue${ok > 1 ? 's' : ''} en entier${todo.length > ok ? `, ${todo.length - ok} en extrait` : ''}` : 'Ces sites refusent la lecture : YAK utilise les extraits'); if (topic.current) SEEN.set(topic.current, r); if (live.current) setSrc(r); return r
  }
  const brief = (sources: Source[], change?: string): Brief => { const p = project(v.projectId); return { title: v.title.trim(), angle: v.note.trim(), nets: v.nets, max, draft: v.body, brand: p, known: data.memories.filter(m => m.pin || !!p && m.projectId === p.id).slice(0, 12).map(m => m.text), sources: sources.slice(0, 8), now: today(), change } }
  async function run(change?: string) {
    if (!v.title.trim()) return setErr('Écris d’abord le sujet'); if (ia.brain && !vault && !demo) return setAsk(true); setErr(''); setBusy(change ? 'retouche' : 'ecrire')
    try {
      const l = change ? kept : (await read((await find()).filter(s => !off.includes(s.url)))); if (!live.current) return; if (!change) step('ecrire', 'Écriture des trois versions', 'cours')
      const b = brief(l, change), r = await ia.ask(askFor(b), { bare: true, strong: true, about: v.title, pid: v.projectId || undefined }); if (!live.current) return; const d = readDraft(r.answer); if (!d.versions.length) throw new Error('L’IA n’a rien rendu. Relance l’écriture.')
      if (change) setOut(o => o && ({ ...o, versions: o.versions.map(x => x.text === v.body ? { ...x, text: d.versions[0].text } : x) })); else { setOut(d); step('ecrire', 'Écriture des trois versions', 'ok', `${d.facts.length} fait${d.facts.length > 1 ? 's' : ''} avec source`) }
      set({ body: d.versions[0].text }); setWant('')
    } catch (e) { setErr((e as Error).message); if (!change) step('ecrire', 'Écriture des trois versions', 'alerte', 'Arrêtée') } finally { if (live.current) setBusy('') }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); if (!v.title.trim()) return setErr('Écris le sujet de la publication'); const used = kept.filter(s => s.state !== 'trouve').slice(0, 8).map(s => ({ url: s.url, title: s.title })); save('items', { ...item, id: item?.id ?? newId(), type: 'post', title: v.title.trim(), body: v.body.trim() || undefined, note: v.note.trim() || undefined, start: v.start || undefined, url: v.url.trim() || undefined, nets: v.nets.length ? v.nets : undefined, state: v.state, srcs: used.length ? used : undefined, projectId: v.projectId || undefined, createdAt: item?.createdAt ?? new Date().toISOString() } as Item, item ? 'Publication modifiée' : 'Publication ajoutée'); onClose() }
  const side = steps.length > 0 || src.length > 0 || !!out
  return <Modal wide guard icon={Megaphone} title={item ? 'Modifier la publication' : 'Nouvelle publication'} sub="Donne le sujet : YAK se renseigne, puis écrit" onClose={onClose}>{ask && <UnlockModal onClose={() => setAsk(false)} />}<form onSubmit={submit} noValidate className={side ? 'compose on' : 'compose'}>
    <div className="cmain"><div className="field"><label htmlFor={id + 't'}>Sujet</label><input id={id + 't'} className="big" autoFocus={!item} placeholder="Exposition au Louvre en mars 2027" value={v.title} onChange={e => set({ title: e.target.value })} onBlur={() => { if (!item && worthSearch(v.title) && net && !busy) void find() }} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (!busy) void run() } }} /></div>
      <div className="field"><label htmlFor={id + 'n'}>Ce que tu veux dire</label><input id={id + 'n'} placeholder="Facultatif : ton lien avec le sujet, l’offre, le ton" value={v.note} onChange={e => set({ note: e.target.value })} /></div>
      <div className="cols"><div className="field"><span className="lab">Projet</span><ProjectSelect value={v.projectId} onChange={x => set({ projectId: x, nets: nets(x || undefined).length ? nets(x || undefined) : v.nets })} /></div><div className="field"><label htmlFor={id + 'd'}>À publier le</label><input id={id + 'd'} type="date" value={v.start} onChange={e => set({ start: e.target.value })} /></div></div>
      <div className="field"><span className="lab">Réseaux</span><div className="chips">{(list.length ? list : ['instagram', 'facebook', 'tiktok', 'linkedin']).map(n => <button type="button" key={n} className="chip" aria-pressed={v.nets.includes(n)} onClick={() => set({ nets: v.nets.includes(n) ? v.nets.filter(x => x !== n) : [...v.nets, n] })}><NetLogo net={n} size={16} />{NETS[n]?.[0]}</button>)}</div></div>
      <button type="button" className="btn go" disabled={!!busy || !v.title.trim() || !ia.brain} onClick={() => run()}><Search size={17} aria-hidden />{busy === 'ecrire' ? 'YAK travaille…' : net ? out || v.body.trim() ? 'Refaire la recherche et le texte' : 'Rechercher et écrire' : 'Écrire avec l’IA'}</button>
      {!ia.brain ? <small className="quiet">Relie une IA dans Intelligence IA pour écrire les textes.</small> : !vault && !demo && <small className="quiet">YAK te demandera d’ouvrir le coffre pour utiliser {ia.brain.name}.</small>}
      {out && out.versions.length > 1 && <div ref={e => { if (e && !e.dataset.vu) { e.dataset.vu = '1'; e.scrollIntoView({ block: 'center', behavior: 'smooth' }) } }} className="chips vers" role="group" aria-label="Versions">{out.versions.map(x => <button type="button" key={x.name} className="chip" aria-pressed={x.text === v.body} onClick={() => set({ body: x.text })}>{x.name}</button>)}</div>}
      <div className="field"><label htmlFor={id + 'b'}>Texte</label><textarea id={id + 'b'} rows={out || v.body.length > 300 ? 14 : 6} value={v.body} onChange={e => set({ body: e.target.value })} /><small className={over ? 'err' : ''}>{v.body.length.toLocaleString('fr-FR')} signes{v.nets.length > 0 && ` sur ${max.toLocaleString('fr-FR')}`}{over && `, trop long pour ${v.nets.filter(n => (LIMIT[n] ?? 5000) < v.body.length).map(n => NETS[n][0]).join(', ')}`}</small></div>
      {v.body.trim() && ia.brain && <div className="retouch"><div className="chips">{CHANGES.map(([l, c]) => <button type="button" key={l} className="chip sm" disabled={!!busy} onClick={() => run(c)}>{l}</button>)}</div><div className="with"><input aria-label="Ta demande de modification" placeholder="Autre demande : parle du tarif réduit" value={want} onChange={e => setWant(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); if (want.trim() && !busy) void run(want.trim()) } }} /><button type="button" className="btn ghost sm" disabled={!!busy || !want.trim()} onClick={() => run(want.trim())}>{busy === 'retouche' ? 'Écriture…' : 'Modifier'}</button></div></div>}
      <div className="cols"><div className="field"><label htmlFor={id + 'u'}>Lien ou visuel</label><input id={id + 'u'} inputMode="url" placeholder="Une page à lire en premier, si tu en as une" value={v.url} onChange={e => set({ url: e.target.value })} /></div><div className="field"><label htmlFor={id + 's'}>Étape</label><Select id={id + 's'} value={v.state} onChange={e => set({ state: e.target.value })}>{Object.entries(STATES.post).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Select></div></div></div>
    {side && <aside className="cside" aria-label="Recherche">{steps.length > 0 && <ol className="csteps" aria-live="polite">{steps.map(s => { const I = STEP[s.s]; return <li key={s.k}><span className={'fmark ' + s.s}><I size={18} aria-hidden /></span><span className="grow"><b>{s.t}</b>{s.n && <small>{s.n}</small>}</span></li> })}</ol>}
      {!!out?.check.length && <section className="ccheck"><h3>À vérifier avant de publier</h3><ul>{out.check.map(t => <li key={t}>{t}</li>)}</ul></section>}
      {!!out?.facts.length && <section><h3>Faits trouvés</h3><ul className="cfacts">{out.facts.map(f => { const s = src.find(x => x.n === f.n); return <li key={f.t}>{f.t}{s && <a href={s.url} target="_blank" rel="noopener noreferrer">{hostOf(s.url)}</a>}</li> })}</ul></section>}
      {out?.visual && <section><h3>Visuel conseillé</h3><p>{out.visual}</p></section>}
      {src.length > 0 && <section><h3>Sources</h3><ul className="csrc">{src.map(s => <li key={s.url}><input type="checkbox" aria-label={`Utiliser ${s.title}`} checked={!off.includes(s.url)} onChange={() => setOff(o => o.includes(s.url) ? o.filter(x => x !== s.url) : [...o, s.url])} /><a href={s.url} target="_blank" rel="noopener noreferrer"><b>{s.title}</b><small>{hostOf(s.url)}{s.date && `, ${day(s.date)}`}{s.state === 'extrait' && ', extrait'}</small></a></li>)}</ul><small className="quiet">Décoche une page hors sujet, puis relance.</small></section>}</aside>}
    {err && <small className="err full" role="alert">{err}</small>}<footer><button type="button" className="btn ghost" onClick={onClose}>Annuler</button><button className="btn" disabled={!!busy}>{item ? 'Enregistrer' : 'Ajouter'}</button></footer></form></Modal>
}
/** Publier : le texte est copié, chaque réseau s'ouvre au bon endroit, puis on note que c'est fait */
export function PublishModal({ item, onClose }: { item: Item; onClose(): void }) {
  const { data, apply } = useApp(), copy = useCopy(), [ok, setOk] = useState<string[]>([]), nets = item.nets ?? [], text = [item.body || item.title, item.url].filter(Boolean).join('\n\n')
  return <Modal icon={Megaphone} title="Publier" sub={item.title} onClose={onClose}><div className="body impbox"><p className="posttext">{text}</p>{nets.length ? <ul className="mini">{nets.map(n => <li key={n}><span className="sicon"><NetLogo net={n} /></span><span className="grow">{NETS[n]?.[0]}{text.length > (LIMIT[n] ?? 1e6) && <small className="err">Texte trop long de {text.length - LIMIT[n]} signes</small>}</span>{ok.includes(n) && <Check size={17} className="ok0" aria-label="Ouvert" />}<a className="btn ghost sm" href={POST_AT[n] ?? NETS[n]?.[1]} target="_blank" rel="noopener noreferrer" onClick={() => { copy(text, 'Texte'); setOk(o => [...o, n]) }}><ExternalLink size={15} aria-hidden />Copier et ouvrir</a></li>)}</ul> : <button className="btn ghost" onClick={() => copy(text, 'Texte')}><Copy size={16} />Copier le texte</button>}
    <p className="quiet">YAK ne publie pas à ta place : colle le texte dans la page ouverte, ajoute ton visuel et valide.</p><footer><button className="btn ghost" onClick={onClose}>Fermer</button><button className="btn" onClick={() => { apply(published(item, data.items, today()), 'Publication notée'); onClose() }}>C’est publié</button></footer></div></Modal>
}
/** Relevé des abonnés de tous les comptes, en une seule fenêtre */
/** Qui doit publier, et quand : du plus en retard au plus tranquille */
export function Plan({ l, posts, onNew, onOpen }: { l: Account[]; posts: Item[]; onNew(a: Account, due: string): void; onOpen(i: Item): void }) {
  const { project, go } = useApp(), now = today(), rows = plan(l, posts, now)
  if (!rows.length) return <p className="quiet">Donne un rythme de publication à un compte actif : YAK calcule ici la prochaine date.</p>
  return <ul className="rows">{rows.map(({ a, due, late, next }) => { const p = project(a.projectId ?? ''); return <li key={a.id}><span className="sicon"><NetLogo net={a.net} /></span><span className="main"><b>{NETS[a.net]?.[0]} {a.handle}</b><small>{next ? <button className="link2" onClick={() => onOpen(next)}>Prévu : {next.title}</button> : late ? <span className="err">En retard de {late} jour{late > 1 ? 's' : ''}</span> : 'Rien de prévu'}</small></span>{p && <button className="tag" onClick={() => go(`projet/${p.id}/reseaux`)}><AppIcon p={p} size={20} />{p.name}</button>}<time>{when(next?.start ?? due)}</time>{next ? <span className="pill good">Prévu</span> : <button className="btn ghost sm" onClick={() => onNew(a, due)}><CalendarPlus size={15} aria-hidden />Préparer</button>}</li> })}</ul>
}
