import { cleanId, luhn } from './company.ts'
import { fold } from './quick.ts'
import type { Company, Data, Project } from '../types.ts'
/** Société du projet, déduite de ce que son site écrit : éditeur et SIREN */
export function companyHint(p: Project, d: Pick<Data, 'companies'>): { name?: string; siren?: string; co?: Company } | null {
  if (p.companyId && d.companies.some(c => c.id === p.companyId)) return null; const f = (re: RegExp) => p.seen?.facts.find(x => re.test(fold(x.k)))?.v?.trim(), name = f(/^(editeur|societe)$/) ?? p.company, s = cleanId(f(/^sire[nt]$/) ?? '').slice(0, 9), siren = luhn(s) && s.length === 9 ? s : undefined, co = d.companies.find(c => siren && c.siren === siren || !!name && fold(c.name) === fold(name))
  return co ? { name: co.name, siren: co.siren, co } : siren ? { name, siren } : null
}
