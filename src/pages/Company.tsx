import { Building2, Copy, ExternalLink, FileText, Plus } from 'lucide-react'
import { useApp } from '../ctx'
import { AppIcon } from '../parts'
import { Empty, type Forms } from '../ui'
import { addDays, addMonths, daysBetween, parse, safeUrl, today } from '../lib/logic'
import type { Company, Project } from '../types'
import { useCopy } from '../bits'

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
  return <section className="card company"><header><h2><Building2 size={22} aria-hidden />{c.name}</h2><span className="btns"><span className={'pill ' + k}>{l}</span>{forms.actions('companies', c)}</span></header>
    {c.closed && <p className="err">Cette société est indiquée comme fermée dans l’annuaire public.</p>}
    <dl className="facts">{rows.filter(r => r[1]).map(([t, v, raw]) => <div key={t}><dt>{t}</dt><dd>{v}{raw && <button className="icon" aria-label={'Copier : ' + t} onClick={() => copy(raw, t)}><Copy size={16} /></button>}</dd></div>)}</dl>
    <div className="chips">{safeUrl(c.kbisUrl) && <a className="chip" href={safeUrl(c.kbisUrl)} target="_blank" rel="noopener noreferrer"><FileText size={16} aria-hidden />Ouvrir le Kbis</a>}{safeUrl(c.statutsUrl) && <a className="chip" href={safeUrl(c.statutsUrl)} target="_blank" rel="noopener noreferrer"><FileText size={16} aria-hidden />Ouvrir les statuts</a>}<a className="chip" href="https://monidenum.fr" target="_blank" rel="noopener noreferrer">Télécharger un nouveau Kbis<ExternalLink size={14} aria-hidden /></a>{c.siren && <a className="chip" href={'https://annuaire-entreprises.data.gouv.fr/entreprise/' + c.siren} target="_blank" rel="noopener noreferrer">Fiche publique<ExternalLink size={14} aria-hidden /></a>}</div>
    {!hideProjects && ps.length > 0 && <div className="chips end">{ps.map(p => <button className="chip" key={p.id} onClick={() => go(`projet/${p.id}/societe`)}><AppIcon p={p} size={22} />{p.name}</button>)}</div>}{c.note && <p className="quiet end">{c.note}</p>}</section>
}
export function CompanySelect({ value, onChange, id }: { value: string; onChange(v: string): void; id?: string }) {
  const { data } = useApp()
  return <select id={id} aria-label="Société" value={value} onChange={e => onChange(e.target.value)}><option value="">Aucune</option>{[...data.companies].sort((a, b) => a.name.localeCompare(b.name)).map(c => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
}
export function CompanyPage({ p, forms }: { p: Project; forms: Forms }) {
  const { data, patch } = useApp(), c = data.companies.find(x => x.id === p.companyId)
  return <><div className="tools"><label className="inline">Société du projet <CompanySelect value={p.companyId ?? ''} onChange={v => patch('projects', p.id, { companyId: v || undefined }, v ? 'Société reliée' : 'Société détachée')} /></label><button className="btn" onClick={() => forms.add('companies', { linkTo: p.id })}><Plus size={17} />Nouvelle société</button></div>
    {c ? <CompanyCard c={c} forms={forms} hideProjects /> : <Empty>Relie une société pour retrouver son SIRET, son Kbis et ses statuts. La recherche par nom remplit la fiche toute seule.</Empty>}</>
}
export function CompaniesPage({ forms }: { forms: Forms }) {
  const { data } = useApp()
  return <><header className="page"><div><h1>Sociétés</h1><p className="lead">SIRET, TVA, Kbis et statuts, prêts à copier.</p></div><button className="btn" onClick={() => forms.add('companies')}><Plus size={17} />Nouvelle société</button></header>
    {data.companies.length ? <div className="stackg">{[...data.companies].sort((a, b) => a.name.localeCompare(b.name)).map(c => <CompanyCard key={c.id} c={c} forms={forms} />)}</div> : <Empty>Ajoute ta première société : cherche son nom, le reste se remplit.</Empty>}</>
}
