import { LANCER } from './lib/poste'
import { useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import { FileText, Paperclip, X } from 'lucide-react'
import { useApp } from './ctx'
import { Modal } from './ui'
import { Select } from './select'
import { local, localToken } from './lib/local'
import { MAX_FILES, sizeText, weight } from './lib/joint'
import { kindOf, PK } from './lib/piece'
import type { Company, Item, MailFile } from './types'

const b64 = (b: Blob) => new Promise<string>((ok, no) => { const r = new FileReader(); r.onload = () => ok(String(r.result).replace(/^[^,]*,/, '')); r.onerror = () => no(new Error('Fichier illisible')); r.readAsDataURL(b) })
export const toFile = async (b: Blob, name: string): Promise<MailFile> => ({ name: name.replace(/[\\/:*?"<>|\u0000-\u001f]/g, ' ').trim().slice(0, 150) || 'fichier', size: b.size, data: await b64(b) })
/** Devis, facture ou avoir en vrai PDF, fabriqué sur cet ordinateur */
export async function piecePdf(i: Item, co?: Company): Promise<MailFile> {
  if (!localToken()) throw new Error('Le PDF se fabrique avec « ' + LANCER + ' », sur ton ordinateur.')
  const { Paper } = await import('./pages/Pieces'), box = document.createElement('div'), root = createRoot(box); let html = ''; try { flushSync(() => root.render(<Paper i={i} co={co} />)); html = box.innerHTML } finally { root.unmount() }
  const css: string[] = []; for (const s of document.styleSheets) try { for (const r of s.cssRules) if (r instanceof CSSStyleRule && /\.(paper|pto|ptot|pobj|pmen|psign)\b/.test(r.selectorText) && !/\.(piece|modal|dark)/.test(r.selectorText)) css.push(r.cssText) } catch { /* feuille d'ailleurs */ }
  const name = `${PK[kindOf(i)].one} ${i.ref ?? 'brouillon'}${i.client ? `, ${i.client}` : ''}.pdf`, { data } = await local<{ data: string }>('pdf', { title: name.slice(0, -4), html, css: `:root{--ink:#111;--soft:#555;--line:#ddd;--fill:#f4f4f4;--red:#a81224}*{box-sizing:border-box}h1,p,ul,dl,dd{margin:0}@page{size:A4;margin:16mm}body{margin:0;font:13.5px/1.45 "Segoe UI",Inter,Arial,sans-serif;font-variant-numeric:tabular-nums;color:#111;background:#fff}${css.join('\n')}.paper{padding:0!important;border-radius:0!important}` })
  return { name: name.replace(/[\\/:*?"<>|]/g, ' '), size: Math.round(data.length * .75), data }
}
export const saveFile = (f: MailFile) => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([Uint8Array.from(atob(f.data), c => c.charCodeAt(0))], { type: /\.pdf$/i.test(f.name) ? 'application/pdf' : 'application/octet-stream' })); a.download = f.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 5000) }

/** Joindre un fichier de l'ordinateur, un document rangé dans YAK, un devis ou une facture */
export function Joindre({ files, set, projectId, onErr }: { files: MailFile[]; set(l: MailFile[]): void; projectId?: string; onErr(t: string): void }) {
  const { data, store, demo } = useApp(), input = useRef<HTMLInputElement>(null), [open, setOpen] = useState(false), [busy, setBusy] = useState(''), first = (x: { projectId?: string }) => +(x.projectId !== projectId), docs = data.docs.filter(d => d.path).sort((a, b) => first(a) - first(b) || a.title.localeCompare(b.title)), pieces = data.items.filter(i => i.type === 'piece' && !i.got && i.state !== 'brouillon').sort((a, b) => first(a) - first(b) || (b.start ?? '').localeCompare(a.start ?? ''))
  const add = async (get: () => Promise<MailFile[]>, what: string) => { onErr(''); setBusy(what); try { const l = [...files, ...(await get())]; if (l.length > 10) throw new Error('Dix pièces jointes au plus'); if (weight(l) > MAX_FILES) throw new Error(`Trop lourd : ${sizeText(weight(l))}, pour ${sizeText(MAX_FILES)} au plus. Envoie plutôt un lien Google Drive.`); set(l) } catch (e) { onErr((e as Error).message) } finally { setBusy('') } }
  const pick = (v: string) => { if (!v) return; const [k, id] = [v[0], v.slice(1)]; setOpen(false); if (demo) return onErr('Les documents se joignent dans ta version installée'); if (k === 'd') { const d = docs.find(x => x.id === id)!; void add(async () => { const b = await store.readFile!(d.path!), ext = d.path!.match(/\.\w{2,5}$/)?.[0] ?? ''; return [await toFile(b, /\.\w{2,5}$/.test(d.title) ? d.title : d.title + ext)] }, 'Lecture du document…') } else { const i = pieces.find(x => x.id === id)!, p = data.projects.find(x => x.id === i.projectId); void add(async () => [await piecePdf(i, data.companies.find(c => c.id === p?.companyId) ?? (data.companies.length === 1 ? data.companies[0] : undefined))], 'Fabrication du PDF…') } }
  return <div className="joint" onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); e.stopPropagation(); const l = [...e.dataTransfer.files]; if (l.length) void add(() => Promise.all(l.map(f => toFile(f, f.name))), 'Ajout…') }}>
    <input ref={input} type="file" multiple hidden onChange={e => { const l = [...e.target.files ?? []]; e.target.value = ''; if (l.length) void add(() => Promise.all(l.map(f => toFile(f, f.name))), 'Ajout…') }} />
    {files.map((f, i) => <span className="chip sm jfile" key={i}><FileText size={14} aria-hidden /><span>{f.name}</span><small>{sizeText(f.size)}</small><button type="button" aria-label={`Retirer ${f.name}`} title="Retirer" onClick={() => set(files.filter((_, j) => j !== i))}><X size={14} /></button></span>)}
    <button type="button" className="btn ghost sm" disabled={!!busy} onClick={() => input.current?.click()}><Paperclip size={15} aria-hidden />{busy || 'Joindre un fichier'}</button>{(docs.length > 0 || pieces.length > 0) && <button type="button" className="btn ghost sm" disabled={!!busy} onClick={() => setOpen(true)}><FileText size={15} aria-hidden />Depuis YAK</button>}
    {open && <Modal icon={FileText} title="Joindre depuis YAK" sub="Un devis, une facture ou un document rangé" onClose={() => setOpen(false)}><div className="body">{pieces.length > 0 && <div className="field"><label htmlFor="jp">Devis et factures, en PDF</label><Select id="jp" value="" onChange={e => pick(e.target.value)}><option value="">Choisir</option>{pieces.slice(0, 80).map(i => <option key={i.id} value={'p' + i.id}>{PK[kindOf(i)].one} {i.ref}{i.client ? `, ${i.client}` : ''}</option>)}</Select></div>}{docs.length > 0 && <div className="field"><label htmlFor="jd">Documents</label><Select id="jd" value="" onChange={e => pick(e.target.value)}><option value="">Choisir</option>{docs.slice(0, 200).map(d => <option key={d.id} value={'d' + d.id}>{d.title}</option>)}</Select></div>}</div></Modal>}</div>
}
