import { useState, type FormEvent } from 'react'
import { Cpu, Plus } from 'lucide-react'
import { newId, useApp } from '../ctx'
import { Confirm, Modal } from '../ui'
import { ConnectButton, CX } from '../connect'
import { UnlockModal } from './Vault'
import { seal, unseal } from '../lib/vault'
import { askServer, baseUrl, CLAUDE, listModels } from '../lib/ai'
import { agentsOf } from '../lib/presets'
import { localToken } from '../lib/local'
import { today } from '../lib/logic'
import { wireOf } from './Chat'
import type { AiServer } from '../types'

const PRE: [string, string, boolean][] = [['Ollama', 'http://localhost:11434/v1', true], ['LM Studio', 'http://localhost:1234/v1', true], ['vLLM', 'http://localhost:8000/v1', true], ['DeepSeek', 'https://api.deepseek.com', true], ['Autre serveur', '', false]]
const nb = (n: number) => n.toLocaleString('fr-FR')
export function AiSettings() {
  const { data, go } = useApp(), claude = data.secrets.some(s => s.id === CX.claude), [form, setForm] = useState<AiServer | 'new' | null>(null), month = today().slice(0, 7), use = data.usage.filter(u => u.month === month), name = (id: string) => id.startsWith('p-') ? `Expert ${data.projects.find(p => 'p-' + p.id === id)?.name ?? 'supprimé'}` : agentsOf(data).find(a => a.id === id)?.name ?? 'Agent supprimé', sum = (k: 'calls' | 'input' | 'cached' | 'output' | 'cost') => use.reduce((n, u) => n + u[k], 0)
  return <><section className="card set"><h2>Claude</h2><p>{claude ? 'Relié. La clé est chiffrée dans ton coffre.' : 'Avec ta clé Claude API. L’usage est facturé par Anthropic sur ton compte API : fixe une limite de dépense dans la console.'}</p><div className="btns"><ConnectButton which="claude" label="Relier Claude" /></div></section>
    <section className="card set"><h2>Mes serveurs IA</h2><p>Ollama, LM Studio, vLLM, DeepSeek ou tout serveur au format OpenAI. Tes données vont uniquement là où tu le décides.</p>
      {data.ai.map(s => <div className="conn" key={s.id}><div><b>{s.name}</b><small>{s.model}, {new URL(s.url).host}{s.via && ', par le lanceur'}</small></div><button className="btn ghost" onClick={() => setForm(s)}>Configurer</button></div>)}<button className="btn" onClick={() => setForm('new')}><Plus size={17} />Brancher un serveur</button></section>
    <Common />
    <section className="card set wide2"><h2>Consommation du mois</h2>{use.length ? <><p>{nb(sum('calls'))} demande{sum('calls') > 1 ? 's' : ''}, {nb(sum('input') + sum('output'))} jetons, environ {sum('cost').toLocaleString('fr-FR', { maximumFractionDigits: 2 })} $. {sum('input') > 0 && `${Math.round(sum('cached') / sum('input') * 100)} % de la lecture venait du cache.`}</p><div className="scroll"><table><thead><tr><th>Agent</th><th>Demandes</th><th>Lus</th><th>Cache</th><th>Écrits</th><th>Coût</th></tr></thead><tbody>{[...use].sort((a, b) => b.input - a.input).map(u => <tr key={u.id}><th>{name(u.agentId)}</th><td>{nb(u.calls)}</td><td>{nb(u.input)}</td><td>{nb(u.cached)}</td><td>{nb(u.output)}</td><td>{u.cost ? `${u.cost.toLocaleString('fr-FR', { maximumFractionDigits: 2 })} $` : '—'}</td></tr>)}</tbody></table></div><small>Estimation d’après les prix publics relevés le 28 décembre 2026. La facture du fournisseur fait foi.</small></> : <p>Aucune demande ce mois-ci. <button className="link" onClick={() => go('agents')}>Ouvrir les agents</button></p>}</section>
    {form && <ServerForm item={form === 'new' ? undefined : form} onClose={() => setForm(null)} />}</>
}
/** Un seul réglage pour tous les agents : qui répond, et la limite du mois */
function Common() {
  const { data, save, toast, go } = useApp(), claude = data.secrets.some(s => s.id === CX.claude), l = agentsOf(data), first = l[0], [brain, setBrain] = useState(data.ai.some(s => s.id === first?.brain) ? first.brain : claude || !data.ai.length ? 'claude' : data.ai[0].id), [model, setModel] = useState(first?.model ?? 'auto'), [cap, setCap] = useState(first?.cap ? String(first.cap) : ''), own = data.ai.find(s => s.id === brain), none = !claude && !data.ai.length
  const apply = () => { for (const a of l) save('agents', { ...a, brain, model: own ? own.models?.includes(model) ? model : own.model : model in CLAUDE ? model : 'auto', cap: Number(cap.replace(/\D/g, '')) || undefined, createdAt: a.createdAt || new Date().toISOString() }); toast(`Réglage appliqué à ${l.length} agents`) }
  return <section className="card set"><h2>Réglage commun des agents</h2><p>{none ? 'Sans IA, tes agents calculent et cherchent déjà dans tes dossiers, gratuitement. Relie une IA pour qu’ils rédigent et analysent.' : 'Qui répond, et jusqu’où. Tu peux ensuite régler chaque agent à part.'}</p>
    <div className="cols"><div className="field"><label htmlFor="cb">Fournisseur</label><select id="cb" value={brain} onChange={e => { setBrain(e.target.value); setModel(data.ai.find(s => s.id === e.target.value)?.model ?? 'auto') }}><option value="claude">Claude</option>{data.ai.map(s => <option key={s.id} value={s.id}>{s.name}</option>)}</select></div><div className="field"><label htmlFor="cm">Modèle</label><select id="cm" value={model} onChange={e => setModel(e.target.value)}>{own ? (own.models ?? [own.model]).map(m => <option key={m} value={m}>{m}</option>) : <><option value="auto">Automatique, le moins cher qui convient</option>{Object.entries(CLAUDE).map(([k, m]) => <option key={k} value={k}>{m.name} : {m.hint}</option>)}</>}</select></div></div>
    <div className="field"><label htmlFor="cc">Limite de jetons par agent et par mois</label><input id="cc" inputMode="numeric" placeholder="Sans limite" value={cap} onChange={e => setCap(e.target.value)} /></div><div className="btns"><button className="btn" onClick={apply}>Appliquer à tous</button><button className="btn ghost" onClick={() => go('github/agents')}>Voir leurs savoir-faire</button></div></section>
}
function ServerForm({ item, onClose }: { item?: AiServer; onClose(): void }) {
  const { data, vault, save, remove, toast, demo } = useApp(), old = data.secrets.find(s => s.id === 'cx-ai-' + item?.id), [v, setV] = useState<AiServer>(item ?? { id: newId(), name: '', url: '', model: '', createdAt: new Date().toISOString() }), [key, setKey] = useState(''), [err, setErr] = useState(''), [ok, setOk] = useState(''), [busy, setBusy] = useState(false), [ask, setAsk] = useState(false), [del, setDel] = useState(false), [pi, setPi] = useState([item?.priceIn, item?.priceOut].map(x => x === undefined ? '' : String(x).replace('.', ','))), set = (x: Partial<AiServer>) => { setV(o => ({ ...o, ...x })); setOk('') }
  const home = /^https?:\/\/(localhost|127\.|10\.|192\.168\.|172\.)/.test(baseUrl(v.url) ?? '')
  async function test() {
    setErr(''); setOk(''); if (demo) return setErr('Le branchement marche dans ta version installée.')
    const url = baseUrl(v.url); if (!url) return setErr('Adresse non reconnue, par exemple http://localhost:11434')
    if (v.via && !localToken()) return setErr('Relie d’abord le lanceur local, dans Réglages, Connexions.')
    if (old && !key && !vault) return setAsk(true)
    setBusy(true)
    try {
      const k = key || (old && vault ? (await unseal(vault, old)).password : undefined), models = await listModels(url, k, wireOf(v)), model = v.model || models.find(m => !/embed|rerank|whisper/i.test(m)) || ''
      set({ url, models, model }); if (!model) return setErr('Le serveur répond, mais sans modèle. Écris le nom du modèle à utiliser.')
      let json = v.json; const t = Date.now(), r = await askServer({ ...v, url, json: undefined }, k, model, { system: 'Réponds par un objet JSON {"answer": "Prêt", "actions": []}.', context: '', turns: [{ role: 'user', content: 'Es-tu prêt ?' }], max: 300 }, wireOf(v), m => { json = m })
      setV(o => ({ ...o, url, models, model, json })); setOk(`${model} répond en ${((Date.now() - t) / 1000).toLocaleString('fr-FR', { maximumFractionDigits: 1 })} s${r.answer ? '' : ', mais sans texte'}. ${models.length} modèle${models.length > 1 ? 's' : ''} disponible${models.length > 1 ? 's' : ''}.`)
    } catch (x) { setErr((x as Error).message) } finally { setBusy(false) }
  }
  async function submit(e: FormEvent) {
    e.preventDefault(); setErr(''); const url = baseUrl(v.url), n = (s: string) => { const x = Number(s.replace(',', '.')); return s.trim() && Number.isFinite(x) && x >= 0 ? x : undefined }
    if (!url || !v.model.trim()) return setErr('Il faut l’adresse et le nom du modèle')
    if (key && url.startsWith('http:') && !home) return setErr('Une clé ne doit pas partir en clair : utilise une adresse https')
    if (key && !vault) return setAsk(true)
    if (key) save('secrets', { id: 'cx-ai-' + v.id, type: 'api', label: `Serveur IA ${v.name || new URL(url).host}`, ...await seal(vault!, 'cx-ai-' + v.id, { password: key }), createdAt: old?.createdAt ?? new Date().toISOString() })
    save('ai', { ...v, url, name: v.name.trim() || new URL(url).host, model: v.model.trim(), priceIn: n(pi[0]), priceOut: n(pi[1]) }, 'Serveur IA enregistré'); onClose()
  }
  return <Modal guard wide icon={Cpu} title={item ? item.name : 'Brancher un serveur IA'} sub="Compatible avec le format OpenAI" onClose={onClose}><form className="two" onSubmit={submit} noValidate>
    {!item && <div className="field full"><span className="lab">Quel serveur ?</span><div className="chips">{PRE.map(([n, u]) => <button type="button" className="chip" key={n} aria-pressed={v.name === n} onClick={() => set({ name: n, url: u, via: u.includes('localhost') || undefined, model: '', models: undefined })}>{n}</button>)}</div></div>}
    <div className="field"><label htmlFor="vn">Nom</label><input id="vn" value={v.name} onChange={e => set({ name: e.target.value })} /></div><div className="field"><label htmlFor="vu">Adresse</label><input id="vu" inputMode="url" placeholder="http://localhost:11434" value={v.url} onChange={e => set({ url: e.target.value })} /></div>
    <div className="field"><label htmlFor="vk">Clé, si le serveur en demande une</label><input id="vk" type="password" autoComplete="off" placeholder={old ? 'Déjà enregistrée' : 'Facultatif'} value={key} onChange={e => setKey(e.target.value)} /><small>Chiffrée dans ton coffre.</small></div>
    <div className="field"><label htmlFor="vm">Modèle</label><input id="vm" list="vml" value={v.model} onChange={e => set({ model: e.target.value })} /><datalist id="vml">{v.models?.map(m => <option key={m} value={m} />)}</datalist><small>Vide : le test propose les modèles du serveur.</small></div>
    <div className="field full"><label className="switch"><input type="checkbox" role="switch" checked={!!v.via} onChange={e => set({ via: e.target.checked || undefined })} />Passer par le lanceur de cet ordinateur</label><small>À cocher pour un serveur sur ton ordinateur ou ton réseau. Il ne marchera alors que sur l’appareil où tourne le lanceur. Pour l’utiliser au téléphone, il lui faut une adresse https.</small></div>
    <h3 className="fgroup">Prix en dollars par million de jetons, si tu veux suivre le coût</h3><div className="field"><label htmlFor="p1">Lus</label><input id="p1" inputMode="decimal" value={pi[0]} onChange={e => setPi([e.target.value, pi[1]])} /></div><div className="field"><label htmlFor="p2">Écrits</label><input id="p2" inputMode="decimal" value={pi[1]} onChange={e => setPi([pi[0], e.target.value])} /></div>
    {(err || ok) && <p className={err ? 'err full' : 'okline full'} role="status">{err || ok}</p>}
    <footer>{item && <button type="button" className="link red" onClick={() => setDel(true)}>Débrancher</button>}<button type="button" className="btn ghost" onClick={test} disabled={busy || !v.url}>{busy ? 'Test en cours…' : 'Tester'}</button><button className="btn" disabled={busy}>Enregistrer</button></footer></form>
    {ask && <UnlockModal onClose={() => setAsk(false)} />}{del && item && <Confirm title={`Débrancher ${item.name} ?`} text="YAK oublie l’adresse et la clé. Les agents qui l’utilisent passeront sur l’IA restante." action="Débrancher" onClose={() => setDel(false)} onYes={() => { remove([['ai', item.id], ...(old ? [['secrets', old.id] as ['secrets', string]] : [])]); toast('Serveur débranché'); onClose() }} />}</Modal>
}
