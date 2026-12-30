import { useState } from 'react'
import { Building2, Copy, ExternalLink, FileText, FolderPlus, Plus, RefreshCw, Search } from 'lucide-react'
import { useApp } from '../ctx'
import { AppIcon } from '../parts'
import { Empty, Lookup, Modal, Segment, type Forms } from '../ui'
import { asFound, FoundModal, PublicInfo } from './Found'
import { useCompanyHint } from './Setup'
import { changesOf, findCompany, notices, type Found } from '../lib/company'
import { fold } from '../lib/quick'
import { addDays, addMonths, daysBetween, parse, safeUrl, today, hostOf } from '../lib/logic'
import type { Company, Project } from '../types'
import { useCopy } from '../bits'
import { Select } from '../select'

const full = (s: string) => parse(s).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' })
const group = (s?: string) => s?.replace(/^(\d{3})(\d{3})(\d{3})(\d*)$/, (_, a, b, c, d) => [a, b, c, d].filter(Boolean).join(' '))
/** En pratique, un Kbis est demandé daté de moins de 3 mois */
export function kbisState(c: Company, now: string): [string, string] {
  if (!c.kbisDate) return ['Kbis manquant', '']
  const end = addMonths(c.kbisDate, 3), left = daysBetween(now, end)
  return left < 0 ? ['Kbis de plus de 3 mois', 'bad'] : end <= addDays(now, 14) ? [`Kbis à renouveler dans ${left} jour${left > 1 ? 's' : ''}`, 'warn'] : ['Kbis à jour', 'good']
}
export function CompanyCard({ c, forms, hideProjects }: { c: Company; forms: Forms; hideProjects?: boolean }) {
  const { data, go } = useApp(), copy = useCopy(), now = today(), [l, k] = kbisState(c, now), ps = data.projects.filter(p => p.companyId === c.id)
  const rows: [string, string | undefined, string?][] = [['Forme', c.legal], ['SIREN', group(c.siren), c.siren], ['SIRET du siège', group(c.siret), c.siret], ['N° de TVA', c.tva, c.tva], ['RCS', c.rcs], ['Capital', c.capital], ['Siège', c.address, c.address], ['Dirigeant', c.manager], ['Code activité', c.naf], ['Créée le', c.created && full(c.created)], ['Date du Kbis', c.kbisDate && full(c.kbisDate)]]
  const { patch, toast } = useApp(), [diff, setDiff] = useState<{ k: keyof Company; l: string; was: string | undefined; now: string }[] | null>(null), [busy, setBusy] = useState(false), [pub, setPub] = useState(false), [make, setMake] = useState(false)
  const need = ([['siren', 'SIREN'], ['siret', 'SIRET'], ['address', 'adresse'], ['legal', 'forme'], ['manager', 'dirigeant'], ['capital', 'capital'], ['rcs', 'RCS'], ['kbisDate', 'date du Kbis'], ['pay', 'RIB pour les factures']] as const).filter(([k]) => !c[k] && !(k === 'capital' && /individuelle/i.test(c.legal ?? ''))).map(x => x[1])
  async function refresh() { if (!c.siren) return forms.edit('companies', c); setBusy(true); try { const f = (await findCompany(c.siren)).find(x => x.siren === c.siren); if (!f) return toast('Le registre ne connaît pas ce SIREN', true); if (!!f.closed !== !!c.closed) patch('companies', c.id, { closed: f.closed }); const legal = await notices(c.siren).catch(() => null), d = [...changesOf(c, f), ...(legal?.capital && !c.capital ? [{ k: 'capital' as const, l: 'Capital', was: undefined, now: legal.capital }] : []), ...(legal?.rcs && !c.rcs ? [{ k: 'rcs' as const, l: 'Ville du RCS', was: undefined, now: legal.rcs }] : [])]; if (d.length) setDiff(d); else toast('Tout est à jour avec le registre') } catch (e) { toast((e as Error).message, true) } finally { setBusy(false) } }
  return <section className="card company"><header><h2><Building2 size={22} aria-hidden />{c.name}</h2><span className="btns"><span className={'pill ' + k}>{l}</span><button className="btn ghost sm" disabled={busy} onClick={refresh}><RefreshCw size={15} />{busy ? 'Lecture…' : c.siren ? 'Vérifier au registre' : 'Compléter'}</button>{forms.actions('companies', c)}</span></header>
    {c.closed && <p className="err">Cette société est indiquée comme fermée dans l’annuaire public.</p>}
    <dl className="facts">{rows.filter(r => r[1]).map(([t, v, raw]) => <div key={t}><dt>{t}</dt><dd>{v}{raw && <button className="icon" aria-label={'Copier : ' + t} onClick={() => copy(raw, t)}><Copy size={16} /></button>}</dd></div>)}</dl>
    <div className="chips">{safeUrl(c.kbisUrl) && <a className="chip" href={safeUrl(c.kbisUrl)} target="_blank" rel="noopener noreferrer"><FileText size={16} aria-hidden />Ouvrir le Kbis</a>}{safeUrl(c.statutsUrl) && <a className="chip" href={safeUrl(c.statutsUrl)} target="_blank" rel="noopener noreferrer"><FileText size={16} aria-hidden />Ouvrir les statuts</a>}<a className="chip" href="https://monidenum.fr" target="_blank" rel="noopener noreferrer">Télécharger un nouveau Kbis<ExternalLink size={14} aria-hidden /></a>{c.siren && <a className="chip" href={'https://annuaire-entreprises.data.gouv.fr/entreprise/' + c.siren} target="_blank" rel="noopener noreferrer">Fiche publique<ExternalLink size={14} aria-hidden /></a>}{c.siren && <a className="chip" href={'https://www.pappers.fr/recherche?q=' + c.siren} target="_blank" rel="noopener noreferrer">Pappers<ExternalLink size={14} aria-hidden /></a>}{c.siren && <a className="chip" href={'https://www.societe.com/cgi-bin/search?champs=' + c.siren} target="_blank" rel="noopener noreferrer">societe.com<ExternalLink size={14} aria-hidden /></a>}</div>
    {need.length > 0 && <p className="quiet end">À compléter : {need.join(', ')}. <button className="link" onClick={() => forms.edit('companies', c)}>Remplir</button></p>}{diff && <Modal title="Le registre a du nouveau" sub={c.name} icon={RefreshCw} onClose={() => setDiff(null)}><div className="body"><ul className="sheetrows">{diff.map(x => <li key={x.k}><span className="grow"><b>{x.l}</b><small>{x.was ? `Dans YAK : ${x.was}` : 'Vide dans YAK'}</small><small className="diff">Au registre : {x.now}</small></span></li>)}</ul><footer><button className="btn ghost" onClick={() => setDiff(null)}>Garder ma fiche</button><button className="btn" onClick={() => { patch('companies', c.id, Object.fromEntries(diff.map(x => [x.k, x.now])), 'Fiche mise à jour'); setDiff(null) }}>Mettre à jour</button></footer></div></Modal>}
    {c.siren && <details className="pubd" onToggle={e => setPub((e.target as HTMLDetailsElement).open)}><summary>Dirigeants, chiffres et annonces légales</summary>{pub && <PublicInfo siren={c.siren} />}</details>}{!hideProjects && !ps.length && <p className="ask0 end"><span>Aucun dossier n’est relié à cette société.</span><button className="btn sm" onClick={() => setMake(true)}><FolderPlus size={16} />Créer le dossier</button></p>}{make && <FoundModal found={asFound(c)} onClose={() => setMake(false)} />}{!hideProjects && ps.length > 0 && <div className="chips end">{ps.map(p => <button className="chip" key={p.id} onClick={() => go(`projet/${p.id}/societe`)}><AppIcon p={p} size={22} />{p.name}</button>)}</div>}{c.note && <p className="quiet end">{c.note}</p>}</section>
}
export function CompanySelect({ value, onChange, id }: { value: string; onChange(v: string): void; id?: string }) {
  const { data } = useApp()
  return <Select id={id} aria-label="Société" value={value} onChange={e => onChange(e.target.value)}><option value="">Aucune</option>{[...data.companies].sort((a, b) => a.name.localeCompare(b.name)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
}
export function CompanyPage({ p, forms }: { p: Project; forms: Forms }) {
  const { data, patch } = useApp(), c = data.companies.find(x => x.id === p.companyId), hint = useCompanyHint(p)
  return <><div className="tools"><label className="inline">Société du projet <CompanySelect value={p.companyId ?? ''} onChange={v => patch('projects', p.id, { companyId: v || undefined }, v ? 'Société reliée' : 'Société détachée')} /></label><button className="btn" onClick={() => forms.add('companies', { linkTo: p.id })}><Plus size={17} />Nouvelle société</button></div>
    {c ? <CompanyCard c={c} forms={forms} hideProjects /> : hint.h ? <section className="card hintc"><div><h2>{hint.h.name}</h2><p className="quiet">{hint.h.siren && `SIREN ${hint.h.siren.replace(/(\d{3})(?=\d)/g, '$1 ')}, `}lue dans les mentions légales de {hostOf(p.url) || 'son site'}. Est-ce la société de {p.name} ?</p></div><button className="btn" disabled={hint.busy} onClick={() => void hint.use()}>{hint.busy ? 'Lecture du registre…' : 'Oui, la relier'}</button></section> : <Empty>Relie une société pour retrouver son SIRET, son Kbis et ses statuts. La recherche par nom remplit la fiche toute seule.</Empty>}</>
}
export function CompaniesPage({ forms }: { forms: Forms }) {
  const { data } = useApp(), now = today(), [q, setQ] = useState(''), [show, setShow] = useState('tout'), alert = (c: Company) => kbisState(c, now)[1] !== 'good' || !c.siren || !!c.closed, all = [...data.companies].sort((a, b) => a.name.localeCompare(b.name)), l = all.filter(c => (show === 'tout' || alert(c)) && fold(q).split(/\s+/).every(w => fold([c.name, c.siren, c.siret, c.manager, c.address, ...data.projects.filter(p => p.companyId === c.id).map(p => p.name)].filter(Boolean).join(' ')).includes(w)))
  const [hit, setHit] = useState<Found | null>(null)
  return <><header className="page"><div><h1>Sociétés</h1><p className="lead">Fiches lues au registre public, prêtes à copier, avec leur dossier.</p></div><button className="btn" onClick={() => forms.add('companies')}><Plus size={17} />Nouvelle société</button></header>
    <section className="card quickco"><Lookup focus={false} keep label="Ajouter une société" onPick={setHit} /></section>
    {all.length > 1 && <div className="tools"><Segment label="Sociétés affichées" value={show} onChange={setShow} options={{ tout: `Toutes ${all.length}`, voir: `À compléter ${all.filter(alert).length}` }} /><div className="filter"><label className="fsearch"><Search size={16} aria-hidden /><input type="search" aria-label="Chercher une société" placeholder="Nom, SIREN, projet" value={q} onChange={e => setQ(e.target.value)} /></label></div></div>}
    {l.length ? <div className="stackg">{l.map(c => <CompanyCard key={c.id} c={c} forms={forms} />)}</div> : <Empty>{all.length ? 'Aucune société ne correspond.' : 'Tes sociétés s’affichent ici, avec leur SIRET, leur TVA et leur Kbis à copier. Commence par la recherche au-dessus.'}</Empty>}{hit && <FoundModal key={hit.siren} found={hit} onClose={() => setHit(null)} />}</>
}
