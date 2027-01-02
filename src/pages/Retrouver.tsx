import { LANCER } from '../lib/poste'
import { useState } from 'react'
import { Check, Loader, Monitor, SearchCheck } from 'lucide-react'
import { useApp } from '../ctx'
import { Modal, ProjectSelect } from '../ui'
import { ServiceIcon } from '../parts'
import { keyId } from '../bits'
import { CX } from '../connect'
import { reach } from '../hub'
import { local, localToken } from '../lib/local'
import { seal } from '../lib/vault'
import { whoAmI } from '../lib/github'
import { sitesOf } from '../lib/hub'
import { readSales } from '../lib/stripe'
import { baseUrl } from '../lib/ai'
import { PRE } from './AiSettings'
import { publicSupabaseKey, supabaseHealth, supabaseRef } from '../lib/services'
import { addDays, today } from '../lib/logic'
import { hasFound, type Found } from '../lib/trouve'

const HOST: Record<string, string> = { github: 'github.com', netlify: 'netlify.com', stripe: 'stripe.com', supabase: 'supabase.com', claude: 'claude.ai', google: 'google.com', Ollama: 'ollama.com', 'LM Studio': 'lmstudio.ai', DeepSeek: 'deepseek.com', OpenAI: 'openai.com', Groq: 'groq.com', OpenRouter: 'openrouter.ai' }
/** Cherche sur cet ordinateur ce qui est déjà connecté, montre des noms, et relie seulement ce que tu choisis */
export function Retrouver({ onOpen, onClose }: { /** la suite se passe dans la fenêtre du service */ onOpen(to: 'google' | 'ia', name: string, value: string): void; onClose(): void }) {
  const { data, demo, vault, save, patch, store, project } = useApp(), [l, setL] = useState<Found[] | null>(null), [no, setNo] = useState<{ name: string; project: string }[]>([]), [busy, setBusy] = useState(''), [err, setErr] = useState(''), [res, setRes] = useState<Record<string, { ok: boolean; t: string }>>({}), [pick, setPick] = useState<Record<string, string>>({})
  const pid = (x: Found) => pick[x.id] ?? x.project ?? '', need = (x: Found) => x.to === 'stripe' || x.to === 'supabase', had = (x: Found) => hasFound(data, x, pid(x), PRE.find(p => p.name === x.name)?.url, baseUrl)
  async function find() {
    setErr(''); if (demo) return setErr('La recherche marche dans ta version installée.'); if (!localToken()) return setErr('Ouvre YAK avec « ' + LANCER + ' » : c’est lui qui regarde sur cet ordinateur.'); setBusy('find'); setRes({}); setPick({})
    try { const r = await local<{ list: Found[]; no: { name: string; project: string }[] }>('compte/trouver', { projects: data.projects.filter(p => p.local).map(p => ({ id: p.id, path: p.local })) }); setL(r.list); setNo(r.no) } catch (e) { setErr((e as Error).message) } finally { setBusy('') }
  }
  async function link(x: Found) {
    const say = (ok: boolean, t: string) => setRes(r => ({ ...r, [x.id]: { ok, t } })); if (need(x) && !pid(x)) return say(false, 'Choisis le projet'); if (!vault) return say(false, 'Le coffre s’est refermé'); setBusy(x.id)
    try {
      const { value: v } = await local<{ value: string }>('compte/prendre', { id: x.id }), keep = async (id: string, label: string, more: object = {}, extra: Record<string, string> = {}) => save('secrets', { id, type: 'api', label, ...more, ...await seal(vault, id, { password: v, ...extra }), createdAt: new Date().toISOString() })
      if (x.to === 'google') return onOpen('google', 'Google', v); if (x.to === 'ia' || x.to === 'local') return onOpen('ia', x.name, x.to === 'local' ? '' : v)
      if (x.to === 'github') { const who = await whoAmI(v); await keep(CX.github, 'Connexion GitHub', /^gho_/.test(v) ? {} : { expires: addDays(today(), 90) }, { login: who }); say(true, `Relié au compte ${who}`) }
      else if (x.to === 'claude') { const r = await fetch('https://api.anthropic.com/v1/models?limit=1', { headers: { 'x-api-key': v, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' }, signal: AbortSignal.timeout(12_000) }); if (!r.ok) throw new Error(r.status === 401 ? 'Cette clé n’est plus valable' : `Claude a répondu ${r.status}`); await keep(CX.claude, 'Connexion Claude'); say(true, 'Relié') }
      else if (x.to === 'netlify') { const s = await sitesOf('netlify', v, reach('Netlify')); await keep('cx-netlify', 'Connexion Netlify'); say(true, `Relié, ${s.length} site${s.length > 1 ? 's' : ''}`) }
      else if (x.to === 'stripe') { const p = project(pid(x))!, sales = await readSales(v); await keep(keyId(p), `Stripe ${p.name}`, { projectId: p.id, ...(x.expires && { expires: x.expires }) }); await store.save('sync', { id: 'st-' + p.id, projectId: p.id, at: new Date().toISOString(), sales }); say(true, `Relié à ${p.name}`) }
      else { const s = JSON.parse(v) as { url: string; key: string }, ref = supabaseRef(s.url); if (!ref || !publicSupabaseKey(s.key)) throw new Error('Clé publique incorrecte'); const r = await supabaseHealth(ref, s.key), p = project(pid(x))!; patch('projects', p.id, { supabase: `https://${ref}.supabase.co`, supabaseKey: s.key }); await store.save('sync', { id: 'sb-' + p.id, projectId: p.id, at: new Date().toISOString(), supabase: { ref, ok: true, ...r } }); say(true, `Relié à ${p.name}`) }
    } catch (e) { const m = (e as Error).message; say(false, m === 'expired' ? 'Cet accès a expiré' : m) } finally { setBusy('') }
  }
  // Un accès ne se prend qu'une fois : après un refus, on relance la recherche
  const row = (x: Found) => { const r = res[x.id], on = !r && had(x); return <li key={x.id}><span className="sicon"><ServiceIcon host={HOST[x.name] ?? HOST[x.to]} icon={Monitor} size={19} /></span><span className="grow">{x.name}{x.who && `, ${x.who}`}<small>{x.where}{x.project && project(x.project) ? `, ${project(x.project)!.name}` : ''}</small>{r && <small className={r.ok ? 'ok0' : 'err'} role="status">{r.t}</small>}</span>
    {on ? <span className="pill good">Déjà relié</span> : r?.ok ? <Check size={20} className="ok0" aria-label="Relié" /> : r && r.t !== 'Choisis le projet' ? <button className="btn ghost sm" disabled={!!busy} onClick={find}>Chercher de nouveau</button> : <>{need(x) && !x.project && <ProjectSelect value={pid(x)} onChange={v => setPick(p => ({ ...p, [x.id]: v }))} none="Quel projet ?" />}<button className="btn sm" disabled={!!busy} onClick={() => link(x)}>{busy === x.id ? 'Test…' : 'Relier'}</button></>}</li> }
  const n = data.projects.filter(p => p.local).length, bad = [...new Set(no.map(x => x.name))]
  return <Modal wide icon={SearchCheck} title="Retrouver mes connexions" sub="YAK cherche ce qui est déjà connecté sur cet ordinateur" onClose={onClose}><div className="body">
    {!l && busy !== 'find' && <><ul className="mini"><li><Check size={17} aria-hidden /><span className="grow">Les comptes de tes outils<small>GitHub, Stripe, Netlify et les IA installées ici</small></span></li><li><Check size={17} aria-hidden /><span className="grow">Les fichiers .env de tes projets<small>{n ? `${n} projet${n > 1 ? 's ont' : ' a'} un dossier sur cet ordinateur` : 'Indique le dossier du code dans la fiche d’un projet pour l’inclure'}</small></span></li><li><Check size={17} aria-hidden /><span className="grow">Le fichier Google dans Téléchargements<small>Celui qui commence par « client_secret »</small></span></li></ul><p className="quiet">YAK ne lit ni ton navigateur, ni ses mots de passe. Il te montre des noms, et ne prend que ce que tu choisis.</p></>}
    {busy === 'find' && <div className="waitbox" role="status"><Loader size={26} className="spin" aria-hidden /><b>Recherche sur cet ordinateur…</b></div>}
    {l && busy !== 'find' && (l.length ? <ul className="mini foundl">{l.map(row)}</ul> : <p>Rien trouvé ici. Relie tes services un par un : la page de chacun s’ouvre toute seule.</p>)}
    {bad.length > 0 && busy !== 'find' && <p className="note">Aussi trouvé : {bad.join(' et ')}. YAK ne prend pas ces clés, elles donnent tous les droits. Il lui faut une clé en lecture seule.</p>}
    {err && <p className="err" role="alert">{err}</p>}<footer><button className="btn ghost" onClick={onClose}>Fermer</button><button className={l ? 'btn ghost' : 'btn'} disabled={!!busy} onClick={find}>{l ? 'Chercher de nouveau' : 'Chercher'}</button></footer></div></Modal>
}
