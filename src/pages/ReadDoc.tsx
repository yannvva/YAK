import { useRef, useState } from 'react'
import { ScanText } from 'lucide-react'
import { useApp } from '../ctx'
import { eur } from '../ui'
import { useAsk } from '../ask'
import { UnlockModal } from './Unlock'
import { agentsOf } from '../lib/presets'
import { draftTotal, readDevis, type Draft } from '../lib/devis'
import { luhn } from '../lib/company'
import { readDocument, type Read } from '../lib/ocr'
import { lineHt } from '../lib/piece'

/** Demande à l'IA la même chose que la lecture locale, puis revérifie tout ce qu'elle rend */
const ASK = `Voici le texte d'un devis, d'une demande de client ou de notes de chantier, lu sur une photo ou un PDF. Mets dans "answer" UNIQUEMENT un objet JSON en texte : {"client":"","address":"","siren":"","title":"","lines":[{"t":"description","q":1,"u":"m²","p":45.5,"v":20}]}. p est le prix unitaire hors taxe en euros, 0 s'il n'est pas écrit. v est le taux de TVA. Corrige les fautes de lecture évidentes, ne devine aucun prix, n'ajoute aucune ligne absente du texte, laisse vide ce qui manque. Le client est celui qui reçoit le devis, pas l'entreprise qui l'écrit. "actions" reste vide.`
function fromAi(answer: string): Draft | null {
  try {
    const j = JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1)), str = (v: unknown, n = 200) => typeof v === 'string' && v.trim() ? v.trim().slice(0, n) : undefined, n = (v: unknown) => typeof v === 'number' && Number.isFinite(v) ? v : Number(String(v ?? '').replace(/\s|€/g, '').replace(',', '.')) || 0, si = str(j.siren)?.replace(/\D/g, '').slice(0, 9)
    return { client: str(j.client), address: str(j.address), siren: si && luhn(si) ? si : undefined, title: str(j.title), lines: (Array.isArray(j.lines) ? j.lines : []).slice(0, 200).flatMap((l: any) => str(l?.t, 1000) ? [{ t: str(l.t, 1000)!, q: Math.abs(n(l.q)) || 1, u: str(l.u, 20) ?? 'u', p: Math.round(n(l.p) * 100), v: [20, 10, 5.5, 2.1, 0].includes(n(l.v)) ? n(l.v) : 20 }] : []) }
  } catch { return null }
}
/** Photo, scan, PDF, Word ou Excel : le contenu est montré, puis ajouté au devis une fois relu */
export function ReadDoc({ onUse, projectId }: { onUse(d: Draft, name: string): void; projectId?: string }) {
  const { data, vault } = useApp(), input = useRef<HTMLInputElement>(null), pilot = agentsOf(data).find(a => a.id === 'a-btp') ?? agentsOf(data)[0], ai = useAsk(pilot), [r, setR] = useState<(Read & { name: string }) | null>(null), [d, setD] = useState<Draft | null>(null), [keep, setKeep] = useState<Set<number>>(new Set()), [say, setSay] = useState(''), [part, setPart] = useState(0), [err, setErr] = useState(''), [over, setOver] = useState(false), [ask, setAsk] = useState(false), [byAi, setByAi] = useState(false)
  const show = (x: Draft) => { setD(x); setKeep(new Set(x.lines.map((_, i) => i))) }
  async function load(f?: File) {
    if (!f) return; setErr(''); setD(null); setR(null); setByAi(false); setSay('Ouverture du fichier'); setPart(0)
    try { const x = await readDocument(f, (s, p) => { setSay(s); setPart(p ?? 0) }); if (x.text.replace(/\s/g, '').length < 8) throw new Error('Rien de lisible. Reprends la photo bien à plat, de près et avec de la lumière.'); setR({ ...x, name: f.name }); show(readDevis(x.text, { sirens: data.companies.flatMap(c => c.siren ?? []), names: data.companies.map(c => c.name) })) } catch (e) { setErr((e as Error).message) } finally { setSay('') }
  }
  async function better() { if (!r) return; if (!vault) return setAsk(true); setErr(''); setSay('L’IA relit le document'); setPart(0); try { const a = await ai.ask(ASK, { attach: { title: r.name, text: r.text.slice(0, 16_000) }, bare: true, pid: projectId }), x = fromAi(a.answer); if (!x || !x.lines.length && !x.client) throw new Error('L’IA n’a rien trouvé de plus dans ce document.'); show({ ...x, total: d?.total, regime: d?.regime }); setByAi(true) } catch (e) { setErr((e as Error).message) } finally { setSay('') } }
  const lines = d?.lines.filter((_, i) => keep.has(i)) ?? [], sum = lines.reduce((s, l) => s + lineHt(l), 0), off = !!d?.total && d.lines.length === lines.length && Math.abs(draftTotal(d) - d.total) > 5
  return <div className="readdoc"><input ref={input} type="file" hidden accept="image/*,.pdf,.docx,.xlsx,.csv,.txt" onChange={e => { load(e.target.files?.[0]); e.target.value = '' }} />
    <button type="button" disabled={!!say} className={`dropzone slimzone${over ? ' over' : ''}`} onClick={() => input.current?.click()} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); load(e.dataTransfer.files[0]) }}><ScanText size={20} aria-hidden /><span><b>{say ? `${say}…` : r ? r.name : 'Lire une photo ou un PDF'}</b>{!r && !say && <em>Devis, demande de client, notes de chantier : le client et les lignes se remplissent</em>}</span>{r && !say && <small>Autre fichier</small>}</button>
    {say && <progress max={1} value={part || undefined} aria-label={say} />}{err && <p className="err" role="alert">{err}</p>}
    {d && r && !say && <div className="readout"><p className="quiet">{byAi ? 'Relu par l’IA. ' : r.guessed ? `Lu sur une image, sûr à ${Math.round(r.sure)} %. ` : ''}{d.lines.length ? 'Décoche ce que tu ne veux pas, puis ajoute au devis.' : 'Aucune ligne avec un prix reconnue.'}</p>
      {(d.client || d.title || d.address) && <dl className="plain">{([['Client', d.client], ['Adresse', d.address], ['SIREN', d.siren], ['Objet', d.title]] as const).filter(x => x[1]).map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl>}
      {d.lines.length > 0 && <ul className="sheetrows">{d.lines.map((l, i) => <li key={i} className={keep.has(i) ? '' : 'faded'}><input type="checkbox" aria-label={'Garder ' + l.t} checked={keep.has(i)} onChange={() => setKeep(s => { const n = new Set(s); if (!n.delete(i)) n.add(i); return n })} /><span className="grow"><b>{l.t}</b><small>{String(l.q).replace('.', ',')} {l.u} × {eur(l.p)}, TVA {String(l.v).replace('.', ',')} %</small>{(l.doubt || !l.p) && <small className="warnline">{l.p ? 'À relire : quantité × prix ne donne pas le total écrit.' : 'Prix à compléter.'}</small>}</span><b className="amt">{eur(lineHt(l))}</b></li>)}</ul>}
      {off && <p className="warnline">Le document annonce {eur(d.total!)} hors taxe, les lignes lues font {eur(sum)}. Il manque peut-être une ligne.</p>}{d.total && !off && d.lines.length > 0 && lines.length === d.lines.length && <p className="okline">Le total correspond au document : {eur(sum)} hors taxe.</p>}
      <div className="btns"><button type="button" className="btn sm" disabled={!lines.length && !d.client && !d.title} onClick={() => { onUse({ ...d, lines }, r.name); setD(null); setR(null) }}>Ajouter au devis</button>{ai.brain && !byAi && <button type="button" className="btn ghost sm" onClick={better}><ScanText size={15} />Mieux lire avec l’IA</button>}<details><summary>Voir le texte lu</summary><pre className="pre">{r.text.slice(0, 6000)}</pre></details></div>
      {ai.brain && !byAi && <small className="quiet">Avec l’IA, le texte lu est envoyé à {ai.brain.name}. Sinon, tout reste sur ton ordinateur.</small>}</div>}{ask && <UnlockModal onClose={() => setAsk(false)} />}</div>
}
