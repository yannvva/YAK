import { useRef, useState } from 'react'
import { Download, FileSpreadsheet, FileUp } from 'lucide-react'
import { newId, useApp, type Change } from '../ctx'
import { Modal, ProjectSelect, Segment } from '../ui'
import { Select } from '../select'
import { download } from '../bits'
import { rubOf } from '../lib/team'
import { readFile, type Parsed } from '../lib/office'
import { CAL_COLS, CAL_TYPES, calCells, calHead, calNew, calPlan, calRows, toCsv, type CalType, type Cell, type SheetChange, type SheetOpts, type SheetPlan } from '../lib/calfile'
import { MONEY_COLS, moneyHead, moneyNew, moneyPlan, moneyRows } from '../lib/moneyfile'
import { CONTACT_COLS, contactHead, contactPlan, contactRows, vcfRows } from '../lib/people'
import { today } from '../lib/logic'
import type { Data } from '../types'
import calModel from '../assets/modele-calendrier.xlsx?url'
import moneyModel from '../assets/modele-mouvements.xlsx?url'

type Kit = { file: string; model: string; cols: string[]; what: string; rows(d: Data, only?: string): Cell[][]; head(r: string[][]): { head: number } | null; plan(r: string[][], d: Data, o: SheetOpts): SheetPlan; make(c: SheetChange, id: string, at: string): { id: string }; miss: string }
const KITS: Record<'calendrier' | 'mouvements' | 'contacts', Kit> = {
  contacts: { file: 'yak-contacts', model: '', cols: CONTACT_COLS.slice(0, 10).map(c => c[1]), what: 'contact', rows: (d, o) => contactRows(d, o), head: contactHead, plan: (r, d, o) => contactPlan(r, contactHead(r)!, d, o), make: (c, id, at) => ({ ...c.part, id, createdAt: at }), miss: 'Il faut au moins une colonne Nom et une autre colonne.' },
  calendrier: { file: 'yak-calendrier', model: calModel, cols: CAL_COLS.map(c => c[1]), what: 'élément', rows: (d, o) => calCells(calRows(d, o)), head: calHead, plan: (r, d, o) => calPlan(r, calHead(r)!, d, today(), o), make: (c, id, at) => calNew(c as SheetChange & { type: CalType }, id, at), miss: 'Il faut au moins une colonne Titre et une colonne Date.' },
  mouvements: { file: 'yak-mouvements', model: moneyModel, cols: MONEY_COLS.map(c => c[1]), what: 'mouvement', rows: (d, o) => moneyRows(d, o) as Cell[][], head: moneyHead, plan: (r, d, o) => moneyPlan(r, moneyHead(r)!, d, today(), o), make: moneyNew, miss: 'Il faut au moins les colonnes Libellé, Montant et Date.' },
}
/** Le modèle est un fichier du site, ou une adresse data: dans la démo d'une seule page */
const bytes = async (u: string) => u.startsWith('data:') ? Uint8Array.from(atob(u.slice(u.indexOf(',') + 1)), c => c.charCodeAt(0)) : new Uint8Array(await (await fetch(u)).arrayBuffer())
const s = (n: number) => n > 1 ? 's' : ''
/** Fichier type, export et import avec aperçu. Rien n'est écrit avant ton accord. */
export function SheetBody({ kit: name, projectId, onDone }: { kit: keyof typeof KITS; projectId?: string; onDone(): void }) {
  const k = KITS[name], { data: all, own, apply, toast, access } = useApp(), data = projectId ? all : name === 'mouvements' ? { ...all, money: own.money } : all, input = useRef<HTMLInputElement>(null), [doc, setDoc] = useState<Parsed | null>(null), [file, setFile] = useState(''), [n, setN] = useState(0), [err, setErr] = useState(''), [over, setOver] = useState(false), [flip, setFlip] = useState<Set<number>>(new Set()), [alias, setAlias] = useState<Record<string, string>>({}), [base, setBase] = useState<CalType>('tache'), [sens, setSens] = useState<'expense' | 'income'>('expense'), [show, setShow] = useState('utile'), [busy, setBusy] = useState(false)
  const can = (c: string, x: { projectId?: string; type?: string }) => { const a = access(x.projectId), r = rubOf(c, x); return a.mine || a.edit && !!r && !!a.parts?.includes(r) }
  const rows = doc?.sheets[n]?.rows ?? [], g = rows.length ? k.head(rows) : null, p = g && k.plan(rows, data, { only: projectId, alias, can, ...(name === 'calendrier' ? { base } : { sens }) }), list = p?.list ?? [], on = (c: SheetChange) => !c.skip && !!c.dup === flip.has(c.row), ready = list.filter(on), bad = list.filter(c => c.bad), fresh = ready.filter(c => c.fresh).length, same = list.filter(c => c.skip && !c.bad).length
  const seen = list.filter(c => show === 'tout' || (show === 'erreurs' ? c.bad || c.warn : !c.skip || c.bad)), hasType = !!g && (g as { map?: Record<string, number> }).map?.[name === 'calendrier' ? 'type' : 'kind'] !== undefined, bank = !!g && ['credit', 'debit'].some(x => (g as { map?: Record<string, number> }).map?.[x] !== undefined)
  async function load(f?: File) { if (!f) return; setErr(''); setDoc(null); setFlip(new Set()); setAlias({}); try { const d = /\.vcf$/i.test(f.name) ? { text: '', sheets: [{ name: 'Carnet', rows: vcfRows(await f.text()) }] } : await readFile(f), i = d.sheets.findIndex(x => k.head(x.rows)); if (i < 0) throw new Error(`Aucun tableau reconnu. ${k.miss} Le plus sûr est de partir du fichier type.`); setDoc(d); setN(i); setFile(f.name); setShow('utile') } catch (e) { setErr((e as Error).message) } }
  async function out(kind: 'type' | 'xlsx' | 'csv') {
    setBusy(true)
    try {
      const names = data.projects.filter(x => !projectId || x.id === projectId).map(x => x.name), cells = kind === 'type' ? undefined : k.rows(data, projectId), ok = kind === 'type' && !k.model ? download(`modele-${name}.csv`, toCsv(k.cols, [['Exemple : Marie Dupont', 'Atelier Dupont', 'Client', 'marie@exemple.fr', '06 00 00 00 00', '1 rue Exemple, 75000 Paris', '', '', 'Préfère le matin', '']])) : kind === 'csv' ? download(k.file + '.csv', toCsv(k.cols, cells!)) : download(kind === 'type' ? `modele-${name}.xlsx` : k.file + '.xlsx', (await import('../lib/calxlsx')).fillXlsx(await bytes(k.model), names, cells), 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet')
      toast(!ok ? 'Le téléchargement marche dans ta version installée' : kind === 'type' ? 'Fichier type téléchargé' : `${cells!.length} ${k.what}${s(cells!.length)} dans le fichier`)
    } catch { toast('Le fichier n’a pas pu être préparé. Vérifie ta connexion.', true) } finally { setBusy(false) }
  }
  function run() {
    const at = new Date().toISOString(), id = ready.map(c => c.id ?? newId())
    apply(ready.map((c, i) => (c.id ? { c: c.coll, id: c.id, part: c.part } : { c: c.coll, item: k.make(c, id[i], at) }) as Change), `Import de ${file} : ${[fresh && `${fresh} ajout${s(fresh)}`, ready.length - fresh && `${ready.length - fresh} mise${s(ready.length - fresh)} à jour`].filter(Boolean).join(', ')}`); onDone()
  }
  return <div className="body sheetbody">
    <input ref={input} type="file" hidden accept=".xlsx,.xlsm,.csv,.tsv,.txt,.vcf" onChange={e => { load(e.target.files?.[0]); e.target.value = '' }} />
    {!doc && <div className="sheetget"><button type="button" className="btn ghost" disabled={busy} onClick={() => out('type')}><FileSpreadsheet size={17} />Fichier type à remplir</button>{k.model && <button type="button" className="btn ghost" disabled={busy} onClick={() => out('xlsx')}><Download size={17} />Tout exporter en Excel</button>}<button type="button" className="btn ghost" disabled={busy} onClick={() => out('csv')}><Download size={17} />{k.model ? 'En CSV' : 'Tout exporter (s’ouvre dans Excel)'}</button></div>}
    <button type="button" className={`dropzone${over ? ' over' : ''}${doc ? ' slimzone' : ''}`} onClick={() => input.current?.click()} onDragOver={e => { e.preventDefault(); setOver(true) }} onDragLeave={() => setOver(false)} onDrop={e => { e.preventDefault(); setOver(false); load(e.dataTransfer.files[0]) }}><FileUp size={doc ? 18 : 26} aria-hidden /><b>{doc ? file : 'Dépose ton fichier Excel ou CSV'}</b><small>{doc ? 'Changer de fichier' : 'YAK compare avec ce qui existe et te montre tout avant d’enregistrer. Le fichier reste dans ton navigateur.'}</small></button>
    {err && <p className="err" role="alert">{err}</p>}
    {!doc && !err && <ul className="tips"><li>Exporte, modifie dans Excel, puis redépose : chaque ligne retrouve sa fiche, sans doublon.</li><li>Une case vide ne change rien. Un tiret (-) efface la valeur.</li><li>Une ligne retirée du fichier reste dans YAK.</li></ul>}
    {doc && p && <>
      {(doc.sheets.length > 1 && doc.sheets.filter(x => k.head(x.rows)).length > 1 || !hasType && !bank && name !== 'contacts') && <div className="cols">{doc.sheets.filter(x => k.head(x.rows)).length > 1 && <div className="field"><label htmlFor="shn">Feuille</label><Select id="shn" value={n} onChange={e => { setN(+e.target.value); setFlip(new Set()) }}>{doc.sheets.map((x, i) => k.head(x.rows) ? <option key={i} value={i}>{x.name}</option> : null)}</Select></div>}
        {!hasType && name === 'calendrier' && <div className="field"><label htmlFor="sht">Les lignes sans type sont</label><Select id="sht" value={base} onChange={e => setBase(e.target.value as CalType)}>{Object.entries(CAL_TYPES).map(([v, l]) => <option key={v} value={v}>{l}</option>)}</Select><small>Une ligne avec une heure devient un rendez-vous.</small></div>}
        {!hasType && !bank && name === 'mouvements' && <div className="field"><span className="lab">Les montants positifs sont</span><Segment label="Sens des montants" value={sens} onChange={v => setSens(v as 'income')} options={{ expense: 'Des dépenses', income: 'Des revenus' }} /></div>}</div>}
      {p.unknown.length + Object.keys(alias).length > 0 && <fieldset className="aliases"><legend>Projets non reconnus</legend>{[...p.unknown.map(u => u[0]), ...Object.keys(alias)].map(u => <div key={u}><span>« {u} »</span><ProjectSelect value={alias[u] === undefined ? '?' : alias[u]} onChange={v => setAlias(a => ({ ...a, [u]: v }))} /></div>)}</fieldset>}
      <div className="sheetsum" role="status"><span><b>{fresh}</b> à ajouter</span><span><b>{ready.length - fresh}</b> à mettre à jour</span><span><b>{same}</b> sans changement</span><span className={bad.length ? 'err' : ''}><b>{bad.length}</b> à corriger</span></div>
      {p.samples > 0 && <p className="quiet">{p.samples} ligne{s(p.samples)} d’exemple laissée{s(p.samples)} de côté.</p>}
      {list.length > 0 && <Segment label="Lignes affichées" value={show} onChange={setShow} options={{ utile: 'Ce qui change', erreurs: 'À vérifier', tout: 'Tout' }} />}
      {seen.length ? <ul className="sheetrows">{seen.slice(0, 200).map(c => <li key={c.row} className={c.bad ? 'bad' : c.skip ? 'faded' : ''}><input type="checkbox" aria-label={`Importer la ligne ${c.row}, ${c.title}`} disabled={!!c.skip} checked={on(c)} onChange={() => setFlip(f => { const x = new Set(f); if (!x.delete(c.row)) x.add(c.row); return x })} />
        <span className="grow"><b>{c.title}</b><small>{[c.tag, c.date && c.date.split('-').reverse().join('/'), c.projectId && data.projects.find(x => x.id === c.projectId)?.name].filter(Boolean).join(', ')}</small>{c.diff.map(x => <small className="diff" key={x}>{x}</small>)}{c.warn && <small className="warnline">{c.warn}</small>}{c.bad && <small className="err">Ligne {c.row} : {c.skip}</small>}</span>
        <span className={'pill ' + (c.bad ? 'bad' : c.skip ? '' : c.dup ? 'warn' : c.fresh ? 'good' : 'warn0')}>{c.bad ? 'À corriger' : c.skip ? c.skip === 'déjà à jour' ? 'À jour' : 'Ignoré' : c.dup ? 'Doublon ?' : c.fresh ? 'Nouveau' : 'Modifié'}</span></li>)}{seen.length > 200 && <li className="quiet">Et {seen.length - 200} autres lignes, traitées aussi.</li>}</ul> : <p className="quiet">{list.length ? show === 'erreurs' ? 'Rien à vérifier.' : 'Tout est déjà à jour.' : 'Aucune ligne à importer dans cette feuille.'}</p>}</>}
    <footer>{doc && <button type="button" className="btn ghost" onClick={() => { setDoc(null); setErr('') }}>Retour</button>}<button type="button" className="btn" disabled={!ready.length} onClick={run}>{ready.length ? `Enregistrer ${ready.length} ligne${s(ready.length)}` : 'Enregistrer'}</button></footer></div>
}
export const CalSheet = ({ projectId, onClose }: { projectId?: string; onClose(): void }) => <Modal wide icon={FileSpreadsheet} title="Calendrier en Excel ou CSV" sub="Mets à jour tout le calendrier avec un seul fichier" onClose={onClose}><SheetBody kit="calendrier" projectId={projectId} onDone={onClose} /></Modal>
