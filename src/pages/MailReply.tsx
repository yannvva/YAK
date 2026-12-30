import { useState } from 'react'
import { Bot } from 'lucide-react'
import { useApp } from '../ctx'
import { Modal } from '../ui'
import { leftToday, setMode, useMode } from '../courrier'
import { DAILY, MODES, type Mode } from '../lib/reponse'
import { Select } from '../select'
import type { Secret } from '../types'

const IDEAS: [string, string][] = [['Horaires', 'Je réponds du lundi au vendredi, de 9 h à 18 h.'], ['Livraison', 'Expédition sous 48 h ouvrées, livraison en 3 à 5 jours.'], ['Retours', 'Retour possible sous 14 jours, frais à la charge du client.'], ['Devis', 'Un devis est toujours fait après une visite ou des plans.'], ['Ton', 'Toujours au vouvoiement, phrases courtes, signe « L’équipe ».'], ['À ne pas faire', 'Ne jamais donner de prix sans m’en parler.']]
/** Quand préparer les réponses, et ce que YAK doit savoir pour bien répondre */
export function ReplySetup({ boxes, sample, onClose }: { boxes: Secret[]; sample: boolean; onClose(): void }) {
  const { patch, toast, go, data } = useApp(), mode = useMode(), [m, setM] = useState<Mode>(mode), [id, setId] = useState(boxes[0]?.id ?? ''), [txt, setTxt] = useState<Record<string, string>>(() => Object.fromEntries(boxes.map(b => [b.id, b.brief ?? '']))), t = txt[id] ?? '', ai = data.ai.length > 0 || data.secrets.some(s => s.id === 'cx-claude')
  const save = () => { setMode(m); if (!sample) for (const b of boxes) if ((b.brief ?? '') !== txt[b.id].trim()) patch('secrets', b.id, { brief: txt[b.id].trim() || undefined }); toast(sample ? 'Les consignes se gardent dans ta version installée' : m === 'fond' ? 'YAK prépare tes réponses dès leur arrivée' : 'Réglage enregistré'); onClose() }
  return <Modal wide icon={Bot} title="Réponses préparées" sub="YAK rédige, tu relis et tu envoies" onClose={onClose}><div className="body">
    <div className="field" role="radiogroup" aria-labelledby="rmode"><span className="lab" id="rmode">Quand préparer une réponse ?</span><div className="modes">{(Object.keys(MODES) as Mode[]).map(k => <button type="button" key={k} role="radio" aria-checked={m === k} onClick={() => setM(k)}><b>{MODES[k][0]}</b><small>{MODES[k][1]}</small></button>)}</div></div>
    {m === 'fond' && <p className="note">Seulement les mails importants des trois derniers jours, écrits par une personne. Marche tant que YAK et ton coffre sont ouverts : règle la durée du coffre dans <button type="button" className="link" onClick={() => { onClose(); go('coffre') }}>Accès et clés</button>. Au plus {DAILY} réponses par jour, il en reste {leftToday()}.</p>}
    {m !== 'non' && !ai && <p className="err">Relie d’abord une IA. <button type="button" className="link" onClick={() => { onClose(); go('ia') }}>Choisir une IA</button></p>}
    <h3 className="fgroup">Ce que YAK doit savoir</h3>{boxes.length > 1 && <div className="field"><label htmlFor="rbox">Boîte</label><Select id="rbox" value={id} onChange={e => setId(e.target.value)}>{boxes.map(b => <option key={b.id} value={b.id}>{b.handle ?? b.label}</option>)}</Select></div>}
    <div className="field"><label htmlFor="rbrief">Consignes pour cette boîte</label><textarea id="rbrief" rows={6} maxLength={2000} placeholder="Délais, retours, prix, ton, ce qu’il ne faut jamais promettre" value={t} onChange={e => setTxt(o => ({ ...o, [id]: e.target.value }))} /><small>Lues par l’IA avant chaque réponse. N’y mets aucun mot de passe.</small></div>
    <div className="chips">{IDEAS.filter(x => !t.includes(x[1])).map(([l, x]) => <button type="button" key={l} className="chip sm" onClick={() => setTxt(o => ({ ...o, [id]: `${(o[id] ?? '').trimEnd()}${o[id]?.trim() ? '\n' : ''}${x}` }))}>{l}</button>)}</div>
    <footer><button type="button" className="btn ghost" onClick={onClose}>Annuler</button><button type="button" className="btn" onClick={save}>Enregistrer</button></footer></div></Modal>
}
