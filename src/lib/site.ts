import type { Data, Project } from '../types.ts'
export type SiteInfo = { url: string; title: string; desc: string; image: boolean; emails: string[]; phones: string[]; siren?: string; siret?: string; tva?: string; social: string[]; apps: string[]; legal?: string; contact?: string; sitemap: boolean; robots: boolean; pages: number; thin: boolean }
const NET: Record<string, string> = { instagram: 'Instagram', tiktok: 'TikTok', facebook: 'Facebook', linkedin: 'LinkedIn', youtube: 'YouTube', pinterest: 'Pinterest', apple: 'App Store', google: 'Google Play' }
/** Ce que la lecture d'un site remplit dans le dossier, sans rien remplacer, et ce qui manque sur le site */
export function fromSite(p: Project, i: SiteInfo, d: Data, at: string) {
  const links = [...i.social, ...i.apps].map(url => ({ url, label: Object.entries(NET).find(([k]) => url.includes(k))?.[1] ?? 'Lien' })).filter(l => !p.links?.some(x => x.url === l.url)), co = i.siren ? d.companies.find(c => c.siren === i.siren) : undefined
  const missing = [!i.desc && 'Description pour Google', !i.image && 'Image de partage', !i.legal && 'Lien vers les mentions légales', !!i.legal && !i.siren && 'SIREN dans les mentions légales', !i.contact && !i.emails.length && 'Moyen de contact', !i.sitemap && 'Plan du site (sitemap.xml)'].filter((x): x is string => !!x)
  const facts = ([['Titre', i.title], ['Description', i.desc], ['E-mail', i.emails.join(', ')], ['Téléphone', i.phones.join(', ')], ['SIREN', i.siren], ['SIRET', i.siret], ['TVA', i.tva], ['Pages liées depuis l’accueil', String(i.pages)]] as [string, string | undefined][]).flatMap(([k, v]) => v ? [{ k, v }] : [])
  const audit = [...new Set([...p.audit ?? [], ...(i.legal ? ['mentions'] : []), ...(i.url.startsWith('https') ? ['https'] : []), ...(i.sitemap ? ['sitemap'] : []), ...(i.image ? ['partage'] : [])])]
  const part: Partial<Project> = { seen: { at, title: i.title || undefined, desc: i.desc || undefined, facts, missing }, audit, ...(!p.description && i.desc && { description: i.desc.slice(0, 160) }), ...(links.length && { links: [...p.links ?? [], ...links] }), ...(!p.companyId && co && { companyId: co.id }) }
  return { part, mails: i.emails.filter(e => !d.mailboxes.some(m => m.address.toLowerCase() === e)), missing }
}
