import { useId, useState, type FormEvent } from 'react'
import { Plus, X } from 'lucide-react'
import { newId, useApp, type Change } from '../ctx'
import { IconBtn, Modal, Segment } from '../ui'
import { COLORS, KINDS, PAGES, ALWAYS, pagesOf, START, STATUS, type Kind, type Link, type Page, type Project, type Status } from '../types'
import { parseRepo } from '../lib/github'
import { driveId, driveUrl, publicSupabaseKey, supabaseRef } from '../lib/services'
import { CompanySelect } from './Company'
import { AppIcon, KIND_ICON } from '../parts'
import { hostOf, parseAmount, parseSites, safeUrl } from '../lib/logic'

const PRESETS: [string, string][] = [['Firebase', 'https://console.firebase.google.com'], ['Stripe', 'https://dashboard.stripe.com'], ['Analytics', 'https://analytics.google.com'], ['Search Console', 'https://search.google.com/search-console']]
const SHORT = [['admin', 'Page d’administration', 'monsite.fr/admin'], ['repo', 'Dépôt GitHub', 'proprietaire/depot'], ['drive', 'Dossier Google Drive', 'https://drive.google.com/drive/folders/…'], ['supabase', 'Projet Supabase', 'https://xxxx.supabase.co'], ['supabaseKey', 'Clé publique Supabase', 'sb_publishable_…']] as const
const EXTRA = [['host', 'Hébergeur'], ['registrar', 'Domaine acheté chez'], ['stack', 'Technologies'], ['local', 'Dossier du code sur ton ordinateur'], ['account', 'Compte utilisé pour gérer le site']] as const

/** Réduit une image à 160 px pour la garder dans la fiche du projet */
async function shrink(f: File) {
  const b = await createImageBitmap(f), c = document.createElement('canvas'), k = 160 / Math.max(b.width, b.height)
  c.width = c.height = 160; c.getContext('2d')!.drawImage(b, (160 - b.width * k) / 2, (160 - b.height * k) / 2, b.width * k, b.height * k)
  return c.toDataURL('image/webp', .9)
}
/** Ce que tes connexions savent déjà de ce projet, à prendre d'un clic */
function useKnown(p: Project) {
  const { data } = useApp(), h = hostOf(p.url), hub = data.sync.find(s => s.id === 'hb-' + p.id)?.hub, links: Link[] = [], more = (label: string, url?: string) => { if (url && safeUrl(url)) links.push({ label, url }) }
  more(hub?.host?.service ?? '', hub?.host?.admin); more('Analytics', hub?.stats?.url); if (h && hub?.search) more('Search Console', `https://search.google.com/search-console?resource_id=${encodeURIComponent('sc-domain:' + h)}`)
  const dom = h.replace(/^www\./, ''), mails = [...new Set([...data.secrets.filter(s => s.type === 'mail').map(s => s.handle), ...data.mailboxes.map(m => m.address), ...data.contacts.filter(c => c.projectId === p.id).map(c => c.email)])].filter((m): m is string => !!m && !!m.includes('@')), mine = mails.filter(m => dom && m.toLowerCase().endsWith('@' + dom))
  return { links, mails: [...mine, ...mails.filter(m => !mine.includes(m))], best: mine[0] ?? (dom ? `contact@${dom}` : undefined), sure: !!mine[0], hosts: [...new Set([hub?.host?.service, ...data.sync.map(s => s.hub?.host?.service), ...data.projects.map(q => q.host)])].filter((v): v is string => !!v) }
}
export function ProjectForm({ item, onClose, onDelete }: { item?: Project; onClose(): void; onDelete?(): void }) {
  const { data, save, patch, go, apply } = useApp(), uid = useId()
  const [many, setMany] = useState(false)
  const [p, setP] = useState<Project>(() => item ?? { id: newId(), name: '', status: 'encours', color: COLORS[data.projects.length % COLORS.length], createdAt: new Date().toISOString() })
  const [links, setLinks] = useState<Link[]>(item?.links ?? [])
  const [goal, setGoal] = useState(item?.goal ? String(item.goal / 100).replace('.', ',') : '')
  const [mail, setMail] = useState('')
  const [err, setErr] = useState<Record<string, string>>({}), [start, setStart] = useState(!item)
  const [sc, setSc] = useState({ repo: item?.repo ?? '', admin: item?.admin ?? '', drive: item?.drive ?? '', supabase: item?.supabase ?? '', supabaseKey: item?.supabaseKey ?? '' })
  const set = (x: Partial<Project>) => setP(o => ({ ...o, ...x })), k = useKnown(p), boxes = data.mailboxes.filter(m => m.projectId === p.id)

  function submit(e: FormEvent) {
    e.preventDefault()
    const bad: Record<string, string> = {}
    const name = p.name.trim() || parseSites(p.url ?? '', []).ok[0]?.name || ''
    if (!name) bad.name = 'Donne un nom au projet'
    const url = safeUrl(p.url)
    if (p.url?.trim() && !url) bad.url = 'Adresse web non reconnue, par exemple monsite.fr'
    const twin = url && data.projects.find(x => x.id !== p.id && hostOf(x.url) === hostOf(url))
    if (twin) bad.url = `Ce site est déjà lié au projet ${twin.name}`
    const used = links.filter(l => l.url.trim())
    if (used.some(l => !safeUrl(l.url))) bad.links = 'Un des liens n’est pas une adresse web'
    if (mail.trim() && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(mail.trim())) bad.mail = 'Adresse e-mail non reconnue'
    const rp = parseRepo(sc.repo), dr = driveId(sc.drive), sb = supabaseRef(sc.supabase), sk = sc.supabaseKey.trim()
    if (sc.admin.trim() && !safeUrl(sc.admin)) bad.admin = 'Adresse web non reconnue'
    if (sc.drive.trim() && !dr) bad.drive = 'Colle l’adresse du dossier ouvert dans Google Drive'
    if (sc.supabase.trim() && !sb) bad.supabase = 'Colle l’adresse du projet, par exemple https://xxxx.supabase.co'
    if (sk && !publicSupabaseKey(sk)) bad.supabaseKey = 'Ici, seulement la clé publique. Une clé secrète se range dans Accès et clés.'
    if (sc.repo.trim() && !rp) bad.repo = 'Écris proprietaire/depot ou colle l’adresse GitHub'
    const g = goal.trim() ? parseAmount(goal) : undefined
    if (g === null) bad.goal = 'Écris un montant, par exemple 1500'
    setErr(bad)
    if (Object.keys(bad).length) return
    const next: Project = { ...p, name, url, repo: rp, admin: safeUrl(sc.admin), drive: dr && driveUrl(dr), supabase: sb && `https://${sb}.supabase.co`, supabaseKey: sk || undefined, goal: g || undefined, links: used.map(l => ({ label: l.label.trim() || hostOf(l.url), url: safeUrl(l.url)! })) }
    if (item) {
      const part = Object.fromEntries((Object.keys({ ...item, ...next }) as (keyof Project)[]).filter(k => JSON.stringify(next[k]) !== JSON.stringify(item[k])).map(k => [k, next[k]]))
      if (Object.keys(part).length) patch('projects', p.id, part, 'Projet modifié')
    } else {
      const l: Change[] = [{ c: 'projects', item: next }]
      if (start) {
        const now = p.createdAt
        START[p.kind ?? 'site'].forEach(title => l.push({ c: 'tasks', item: { id: newId(), title, projectId: p.id, done: false, createdAt: now } }))
        if (url) l.push({ c: 'items', item: { id: newId(), type: 'env', title: 'Site public', env: 'prod', state: p.status === 'actif' ? 'ligne' : 'travaux', url, category: p.host, projectId: p.id, createdAt: now } })
      }
      if (mail.trim() && !data.mailboxes.some(m => m.address === mail.trim())) l.push({ c: 'mailboxes', item: { id: newId(), address: mail.trim(), projectId: p.id, createdAt: p.createdAt } })
      apply(l, `${name} est lié à YAK`)
    }
    if (item && mail.trim() && !data.mailboxes.some(m => m.address === mail.trim())) save('mailboxes', { id: newId(), address: mail.trim(), projectId: p.id, createdAt: p.createdAt })
    onClose(); if (!item) go('projet/' + p.id)
  }
  return (
    <Modal wide guard title={item ? 'Modifier ' + item.name : 'Nouveau projet'} onClose={onClose}>
      {!item && <div className="body tight"><Segment label="Mode d’ajout" value={many ? 'many' : 'one'} options={{ one: 'Un projet', many: 'Plusieurs sites d’un coup' }} onChange={v => setMany(v === 'many')} /></div>}
      {many ? <BulkAdd onClose={onClose} /> : <form onSubmit={submit} noValidate>
        <div className="cols">
          <div className="field"><label htmlFor={uid + 'n'}>Nom</label><input id={uid + 'n'} autoFocus value={p.name} onChange={e => set({ name: e.target.value })} aria-invalid={!!err.name} />{err.name && <small className="err">{err.name}</small>}</div>
          <div className="field"><label htmlFor={uid + 'u'}>Adresse du site</label><input id={uid + 'u'} inputMode="url" placeholder="monsite.fr" value={p.url ?? ''} onChange={e => set({ url: e.target.value })} aria-invalid={!!err.url} />{err.url && <small className="err">{err.url}</small>}</div>
        </div>
        <div className="field"><span className="lab">Type de projet</span><div className="kinds">{(Object.keys(KINDS) as Kind[]).map(k => { const I = KIND_ICON[k]; return <button type="button" key={k} aria-pressed={(p.kind ?? 'site') === k} onClick={() => set({ kind: k, pages: undefined })}><I size={22} aria-hidden />{KINDS[k].label}</button> })}</div></div>
        <div className="field"><span className="lab">Pages du dossier</span><div className="chips">{(Object.keys(PAGES) as Page[]).filter(x => !ALWAYS.includes(x)).map(x => { const on = pagesOf(p).includes(x); return <button type="button" className="chip" key={x} aria-pressed={on} onClick={() => { const l = pagesOf(p).filter(y => y !== 'apercu' && y !== 'journal'); set({ pages: on ? l.filter(y => y !== x) : [...l, x] }) }}>{PAGES[x]}</button> })}</div><small>Masquer une page ne supprime rien.</small></div>
        <div className="field"><label htmlFor={uid + 'd'}>Activité</label><input id={uid + 'd'} value={p.description ?? ''} onChange={e => set({ description: e.target.value })} /></div>
        <fieldset className="short"><legend>Raccourcis pour lancer le projet</legend><div className="cols">{SHORT.map(([k, l, ph]) => <div className="field" key={k}><label htmlFor={uid + k}>{l}</label><input id={uid + k} placeholder={ph} value={sc[k]} autoComplete="off" onChange={e => setSc(o => ({ ...o, [k]: e.target.value }))} aria-invalid={!!err[k]} />{err[k] && <small className="err">{err[k]}</small>}</div>)}</div></fieldset>
        <div className="field"><span className="lab">État</span><Segment label="État" value={p.status} options={STATUS} onChange={v => set({ status: v as Status })} /></div>
        <div className="field"><label htmlFor={uid + 'g'}>Objectif de revenus par mois, en euros</label><input id={uid + 'g'} inputMode="decimal" value={goal} onChange={e => setGoal(e.target.value)} />{err.goal && <small className="err">{err.goal}</small>}</div>
        <div className="cols"><div className="field"><label htmlFor={uid + 'co'}>Société</label><CompanySelect id={uid + 'co'} value={p.companyId ?? ''} onChange={v => set({ companyId: v || undefined })} /></div>
          <div className="field"><span className="lab">Logo</span><div className="with"><AppIcon p={p} size={44} /><label className="btn ghost sm">{p.logo ? 'Changer' : 'Choisir une image'}<input type="file" accept="image/*" hidden onChange={async e => { const f = e.target.files?.[0]; e.target.value = ''; if (!f) return; try { set({ logo: await shrink(f) }) } catch { setErr(x => ({ ...x, logo: 'Image illisible' })) } }} /></label>{p.logo && <button type="button" className="link" onClick={() => set({ logo: undefined })}>Retirer</button>}</div>{err.logo && <small className="err">{err.logo}</small>}</div></div>
        <div className="field"><span className="lab">Couleur</span><div className="swatches">{COLORS.map((c, i) => <button type="button" key={c} style={{ background: c }} aria-label={`Couleur ${i + 1}`} aria-pressed={c === p.color} onClick={() => set({ color: c })} />)}</div></div>
        <div className="field"><span className="lab">Autres liens</span>
          {links.map((l, i) => <div className="linkrow" key={i}>
            <input aria-label="Nom du lien" value={l.label} onChange={e => setLinks(a => a.map((x, j) => j === i ? { ...x, label: e.target.value } : x))} />
            <input aria-label={'Adresse de ' + (l.label || 'ce lien')} inputMode="url" placeholder="https://" value={l.url} onChange={e => setLinks(a => a.map((x, j) => j === i ? { ...x, url: e.target.value } : x))} />
            <IconBtn icon={X} label="Retirer ce lien" onClick={() => setLinks(a => a.filter((_, j) => j !== i))} /></div>)}
          {k.links.some(l => !links.some(y => y.url === l.url)) && <div className="chips known"><span className="quiet">Trouvé par tes connexions</span>{k.links.filter(l => !links.some(y => y.url === l.url)).map(l => <button type="button" className="chip" key={l.url} onClick={() => setLinks(a => [...a, l])}><Plus size={14} />{l.label}</button>)}</div>}
          <div className="chips">{PRESETS.filter(([n]) => !links.some(l => l.label === n)).map(([n, u]) => <button type="button" className="chip" key={n} onClick={() => setLinks(a => [...a, { label: n, url: u }])}><Plus size={14} />{n}</button>)}<button type="button" className="chip" onClick={() => setLinks(a => [...a, { label: '', url: '' }])}><Plus size={14} />Autre lien</button></div>{!k.links.length && <small>Relie Netlify, Vercel ou Google une fois dans Réglages, Connexions : l’hébergeur et l’audience se rempliront tout seuls. <button type="button" className="link" onClick={() => { onClose(); go('reglages/connexions') }}>Relier</button></small>}
          {err.links && <small className="err">{err.links}</small>}
        </div>
        <div className="field"><label htmlFor={uid + 'm'}>Adresse e-mail du projet</label>{boxes.length > 0 && <div className="chips">{boxes.map(m => <span className="pill" key={m.id}>{m.address}</span>)}</div>}<input id={uid + 'm'} type="email" list={uid + 'ml'} placeholder={k.best ?? 'contact@monsite.fr'} value={mail} onChange={e => setMail(e.target.value)} /><datalist id={uid + 'ml'}>{k.mails.map(m => <option key={m} value={m} />)}</datalist>{err.mail ? <small className="err">{err.mail}</small> : !mail && k.best && !boxes.some(m => m.address === k.best) && <button type="button" className="link" onClick={() => setMail(k.best!)}>{k.sure ? 'Utiliser' : 'Proposer'} {k.best}</button>}</div>
        {!item && <div className="field"><label className="switch"><input type="checkbox" role="switch" checked={start} onChange={e => setStart(e.target.checked)} />Préparer le dossier</label><small>Ajoute {START[p.kind ?? 'site'].length} premières tâches et l’environnement de production.</small></div>}
        <details open={!!item && EXTRA.some(([k]) => p[k])}><summary>Hébergeur, domaine et technique</summary><div className="cols">{EXTRA.map(([k, l]) => <div className="field" key={k}><label htmlFor={uid + k}>{l}</label><input id={uid + k} list={k === 'host' ? uid + 'hl' : undefined} value={p[k] ?? ''} onChange={e => set({ [k]: e.target.value })} /></div>)}</div></details>
        <footer>{onDelete && <button type="button" className="link red" onClick={onDelete}>Supprimer</button>}<button type="button" className="btn ghost" onClick={onClose}>Annuler</button><button className="btn">{item ? 'Enregistrer' : 'Créer et lier le projet'}</button></footer>
      </form>}
    </Modal>
  )
}

export function BulkAdd({ onClose, initial = '' }: { onClose?(): void; initial?: string }) {
  const { data, apply } = useApp(), id = useId()
  const [text, setText] = useState(initial)
  const { ok, bad } = parseSites(text, data.projects), [kinds, setKinds] = useState<Record<string, Kind>>({}), kindOf = (n: string): Kind => kinds[n] ?? (/^dcr$|b[âa]timent|construction|r[ée]nov/i.test(n) ? 'btp' : /shop|boutique|store|bearpop/i.test(n) ? 'boutique' : 'site')
  return <div className="bulk">
    <div className="field"><label htmlFor={id}>Un site ou un nom de projet par ligne</label><textarea id={id} rows={6} value={text} onChange={e => setText(e.target.value)} placeholder={'monsite.fr\nautresite.com'} /><small className={bad.length ? 'err' : ''}>{bad.length ? `Non reconnu : ${bad.join(', ')}` : 'Les projets déjà liés sont ignorés.'}</small></div>
    {ok.length > 0 && <ul className="mini kindlist">{ok.map(s => <li key={s.name}><b className="grow">{s.name}</b><select aria-label={'Type de ' + s.name} value={kindOf(s.name)} onChange={e => setKinds(k => ({ ...k, [s.name]: e.target.value as Kind }))}>{(Object.keys(KINDS) as Kind[]).map(k => <option key={k} value={k}>{KINDS[k].label}</option>)}</select></li>)}</ul>}
    <footer>{onClose && <button className="btn ghost" onClick={onClose}>Annuler</button>}<button className="btn" disabled={!ok.length} onClick={() => {
      apply(ok.map((s, i): Change => ({ c: 'projects', item: { id: newId(), ...s, kind: kindOf(s.name), status: 'actif', color: COLORS[(data.projects.length + i) % COLORS.length], links: [], createdAt: new Date().toISOString() } })), `${ok.length} projet${ok.length > 1 ? 's liés' : ' lié'} à YAK`); onClose?.()
    }}>{ok.length > 1 ? `Lier ${ok.length} projets` : 'Lier le projet'}</button></footer>
  </div>
}
