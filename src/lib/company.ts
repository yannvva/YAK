import type { Company, Kind } from '../types.ts'

const LEGAL: Record<string, string> = { '1000': 'Entreprise individuelle', '5498': 'EURL', '5499': 'SARL', '5505': 'SA', '5599': 'SA', '5710': 'SAS', '5720': 'SASU', '6540': 'SCI', '9220': 'Association' }
export const cleanId = (s?: string) => (s ?? '').replace(/\D/g, '')
/** Contrôle de clé d'un SIREN (9 chiffres) ou d'un SIRET (14 chiffres) */
export function luhn(s: string) {
  if (!/^(\d{9}|\d{14})$/.test(s)) return false
  let t = 0
  for (let i = 0; i < s.length; i++) { let d = +s[s.length - 1 - i]; if (i % 2) { d *= 2; if (d > 9) d -= 9 } t += d }
  return t % 10 === 0 || (s.startsWith('356000000') && [...s].reduce((a, c) => a + +c, 0) % 5 === 0)
}
/** Numéro de TVA français calculé depuis le SIREN */
export const vat = (siren: string) => `FR${String((12 + 3 * (+siren % 97)) % 97).padStart(2, '0')}${siren}`
const STAFF: Record<string, string> = { '00': '0 salarié', '01': '1 ou 2 salariés', '02': '3 à 5 salariés', '03': '6 à 9 salariés', '11': '10 à 19 salariés', '12': '20 à 49 salariés', '21': '50 à 99 salariés', '22': '100 à 199 salariés' }
/** Activité en clair, d'après la division du code NAF */
const NAFS: Record<string, string> = { '01': 'Agriculture et élevage', '10': 'Industrie alimentaire', '11': 'Fabrication de boissons', '13': 'Industrie textile', '14': 'Habillement', '16': 'Travail du bois', '18': 'Imprimerie', '25': 'Travail des métaux', '31': 'Fabrication de meubles', '32': 'Autres industries', '33': 'Réparation et installation de machines', '35': 'Énergie', '38': 'Déchets et recyclage', '41': 'Construction de bâtiments', '42': 'Génie civil', '43': 'Travaux de construction spécialisés', '45': 'Commerce et réparation automobile', '46': 'Commerce de gros', '47': 'Commerce de détail', '49': 'Transports terrestres', '52': 'Entreposage et transport', '53': 'Poste et livraison', '55': 'Hébergement', '56': 'Restauration', '58': 'Édition et logiciels', '59': 'Vidéo, cinéma et musique', '60': 'Programmation et diffusion', '61': 'Télécommunications', '62': 'Informatique et conseil', '63': 'Services d’information et hébergement', '64': 'Services financiers et holdings', '65': 'Assurance', '66': 'Services financiers', '68': 'Immobilier', '69': 'Droit et comptabilité', '70': 'Conseil de gestion', '71': 'Architecture et ingénierie', '72': 'Recherche', '73': 'Publicité et études de marché', '74': 'Design, photo et autres services', '75': 'Vétérinaires', '77': 'Location', '78': 'Emploi', '79': 'Agences de voyage', '80': 'Sécurité', '81': 'Nettoyage et espaces verts', '82': 'Services aux entreprises', '85': 'Enseignement et formation', '86': 'Santé', '87': 'Hébergement social', '88': 'Action sociale', '90': 'Arts et spectacles', '91': 'Bibliothèques et musées', '93': 'Sport et loisirs', '94': 'Associations', '95': 'Réparation', '96': 'Services à la personne' }
export const nafLabel = (naf?: string) => naf ? NAFS[naf.slice(0, 2)] : undefined
/** Type de dossier le plus proche de l'activité */
export const kindOfNaf = (naf?: string): Kind => { const d = naf?.slice(0, 2) ?? ''; return /^4[123]$|^71$/.test(d) ? 'btp' : /^4[67]$/.test(d) ? 'boutique' : /^(58|62|63)$/.test(d) ? 'app' : 'autre' }
export type Found = Partial<Company> & { name: string; siren: string; /** montrés, pas enregistrés */ activity?: string; staff?: string; sites?: number; heads?: { name: string; role: string }[]; money?: { year: string; ca?: number; net?: number }[]; marks?: string[]; /** la personne a masqué son nom au registre */ hidden?: boolean; /** site d'où vient le numéro */ web?: string }
/** Champs du registre qui diffèrent de la fiche : [champ, ancien, nouveau] */
const DIFF: [keyof Company, string][] = [['name', 'Nom'], ['legal', 'Forme'], ['siren', 'SIREN'], ['siret', 'SIRET du siège'], ['tva', 'N° de TVA'], ['address', 'Siège'], ['manager', 'Dirigeant'], ['naf', 'Code activité'], ['created', 'Créée le']]
export const changesOf = (c: Company, f: Found) => DIFF.flatMap(([k, l]) => { const n = f[k], o = c[k]; return n && String(n).toLowerCase().replace(/\W/g, '') !== String(o ?? '').toLowerCase().replace(/\W/g, '') ? [{ k, l, was: o as string | undefined, now: n as string }] : [] })
/** SIREN écrit dans un lien Pappers, societe.com, annuaire de l'État, Verif, Infogreffe… ou collé tel quel */
export function sirenIn(s: string): string | undefined {
  const t = decodeURIComponent(s.trim().replace(/%(?![0-9a-f]{2})/gi, '')), l = [...t.matchAll(/(?<!\d)(\d{14}|\d{9})(?!\d)/g)].map(m => m[1]).filter(luhn); if (l.length) return l.at(-1)!.slice(0, 9)
  const n = cleanId(t.replace(/^FR\s?\d{2}(?=[\s\d]{9,})/i, '')); return !/[a-z]{3}/i.test(t.replace(/^(siren|siret|rcs)\b/i, '')) && luhn(n) ? n.slice(0, 9) : undefined
}
/** Lien d'une fiche société, et non d'un site */
export const registry = (s: string) => /(pappers\.fr|societe\.com|annuaire-entreprises\.data\.gouv\.fr|infogreffe\.fr|verif\.com|bodacc\.fr|manageo\.fr|societeinfo\.com)/i.test(s)
export const isLink = (s: string) => /^(https?:\/\/|www\.)\S+$|^[a-z0-9-]+(\.[a-z0-9-]+)*\.(fr|com|net|org|eu|io|co|shop|store|app|dev|paris|pro|info|biz|tv|me|online|site|be|ch)(\/\S*)?$/i.test(s.trim())
/** Nom écrit dans un lien d'annuaire sans numéro : « recherche?q=dcr+design », « /entreprise/dcr-design » */
export function nameInLink(s: string): string | undefined {
  try { const u = new URL(/^https?:/i.test(s.trim()) ? s.trim() : 'https://' + s.trim()), q = ['q', 'champs', 'terme', 'search', 'denomination'].map(k => u.searchParams.get(k)).find(Boolean); if (q) return q.trim(); const slug = u.pathname.split('/').filter(x => /[a-z]{3}/i.test(x) && !/^(entreprise|societe|etablissement|recherche|dirigeant|cgi-bin|search|fr)$/i.test(x)).at(-1); return slug?.replace(/\.\w+$/, '').replace(/[-_+]/g, ' ').replace(/\d+/g, '').trim() || undefined } catch { return }
}
/** OVH, hébergeur cité sur des milliers de sites */
const HOSTS = new Set(['424761419'])
/** Numéros SIREN d'une page, du plus probable au moins probable : éditeur d'abord, hébergeur écarté */
export function sirensOf(text: string): string[] {
  const n = new Map<string, number>(); for (const m of text.matchAll(/(?<![\d])(?:FR\s?\d{2}\s?)?(\d{3}[ .\u00a0\u202f]?\d{3}[ .\u00a0\u202f]?\d{3}(?:[ .\u00a0\u202f]?\d{5})?)(?![\d])/g)) {
    const id = cleanId(m[1]); if (!luhn(id)) continue; const s = id.slice(0, 9), before = text.slice(Math.max(0, m.index - 160), m.index).toLowerCase(), near = text.slice(Math.max(0, m.index - 45), m.index + m[0].length + 25).toLowerCase(); if (!/sire[nt]|r\.?c\.?s|immatricul|tva|registre du commerce|capital/.test(near) || HOSTS.has(s)) continue
    n.set(s, (n.get(s) ?? 0) + (/h[ée]berg/.test(before) ? -3 : 2) + (/[ée]dit|propri[ée]t|soci[ée]t[ée]|responsable|vendeur/.test(before) ? 2 : 0)) }
  return [...n].filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]).map(x => x[0])
}
type PageLike = { url: string; title: string; text: string; foot?: string; links: { url: string; text: string }[] }
const LEGALP = /mention|l[ée]gal|legal|cgv|cgu|conditions|confidential|privacy|imprint|a-propos|about|qui-sommes/i
/** Société d'un site : accueil, mentions légales et conditions de vente, puis le registre. Rien n'est deviné : sans numéro, la recherche se fait par le nom et tu choisis. */
export async function companyOfSite(url: string, read: (u: string) => Promise<PageLike>, step: (s: string) => void = () => {}): Promise<{ siren?: string; name?: string; site: string }> {
  const u = new URL(/^https?:/i.test(url.trim()) ? url.trim() : 'https://' + url.trim()), site = u.origin; step('Lecture du site'); const home = await read(u.href), all = (p: PageLike) => sirensOf(`${p.text}\n${p.foot ?? ''}`), first = all(home); if (first.length) return { siren: first[0], site }
  const host = u.hostname.replace(/^www\./, ''), same = home.links.filter(l => { try { return new URL(l.url).hostname.replace(/^www\./, '') === host && LEGALP.test(l.url + ' ' + l.text) } catch { return false } }).map(l => l.url.split('#')[0]), rank = (x: string) => /mention|legal/i.test(x) ? 0 : /cgv|vente/i.test(x) ? 1 : 2
  const list = [...new Set([...same.sort((a, b) => rank(a) - rank(b)), ...['/mentions-legales', '/cgv', '/legal', '/policies/legal-notice', '/conditions-generales-de-vente'].map(p => site + p)])].slice(0, 8); step('Lecture des mentions légales')
  for (let i = 0; i < list.length; i += 3) { const r = await Promise.all(list.slice(i, i + 3).map(x => read(x).then(all, () => [] as string[]))), hit = r.find(x => x.length); if (hit) return { siren: hit[0], site } }
  const label = host.split('.').at(-2) ?? host; return { name: label.replace(/-/g, ' '), site }
}
/** Annuaire public des entreprises (État), sans clé */
export async function findCompany(q0: string, f: typeof fetch = fetch): Promise<Found[]> {
  const id = sirenIn(q0); const inLink = !id && registry(q0) && isLink(q0) ? nameInLink(q0) : undefined; if (!id && !inLink && isLink(q0)) throw new Error('Je ne trouve pas de société dans ce lien. Écris son nom ou son SIREN.')
  const q = id ?? inLink ?? q0
  let r: Response
  try { r = await f('https://recherche-entreprises.api.gouv.fr/search?' + new URLSearchParams({ q, per_page: '8' }), { signal: AbortSignal.timeout(12_000) }) } catch { throw new Error('L’annuaire des entreprises ne répond pas. Remplis la fiche à la main.') }
  if (r.status === 429) throw new Error('Trop de recherches d’affilée. Réessaie dans quelques secondes.')
  if (!r.ok) throw new Error('Recherche refusée. Écris au moins trois lettres ou un numéro SIREN.')
  const shown = (v?: string | null) => v && !/NON-DIFFUSIBLE/i.test(v) ? v : undefined, title = (v?: string) => v ? v.toLowerCase().replace(/(^|[\s'-])\p{L}/gu, c => c.toUpperCase()) : ''
  return ((await r.json()).results ?? []).map((x: any): Found => {
    const heads = (x.dirigeants ?? []).map((d: any) => ({ name: shown(d.denomination) ?? [title(shown(d.prenoms)?.split(/[ ,]/)[0]), title(shown(d.nom))].filter(Boolean).join(' '), role: d.qualite ?? '' })).filter((d: any) => d.name), top = heads.find((d: any) => !/commissaire/i.test(d.role)), c = x.complements ?? {}
    return {
      name: shown(x.nom_raison_sociale) ?? shown(x.nom_complet) ?? '', hidden: !shown(x.nom_raison_sociale) && !shown(x.nom_complet) || undefined, siren: x.siren, siret: x.siege?.siret || undefined, tva: vat(x.siren), legal: LEGAL[x.nature_juridique], address: shown(x.siege?.adresse), naf: x.activite_principale || undefined, created: x.date_creation || undefined, closed: x.etat_administratif === 'C' || undefined,
      activity: nafLabel(x.activite_principale), staff: STAFF[x.tranche_effectif_salarie], sites: x.nombre_etablissements_ouverts || undefined, manager: top?.name, heads: heads.slice(0, 12), money: Object.entries(x.finances ?? {}).map(([year, v]: any) => ({ year, ca: v?.ca ?? undefined, net: v?.resultat_net ?? undefined })).sort((a, b) => b.year.localeCompare(a.year)), marks: [c.est_rge && 'RGE', c.est_qualiopi && 'Qualiopi', c.est_bio && 'Bio', c.est_ess && 'Économie sociale', c.est_societe_mission && 'Société à mission'].filter(Boolean) as string[] }
  })
}
export type Notice = { at: string; what: string; detail?: string; court?: string; url: string }
/** Annonces légales du journal officiel (BODACC), avec le capital et la ville du RCS les plus récents */
export async function notices(siren: string, f: typeof fetch = fetch): Promise<{ list: Notice[]; total: number; capital?: string; rcs?: string }> {
  if (!luhn(siren)) throw new Error('SIREN non reconnu'); let r: Response
  try { r = await f('https://bodacc-datadila.opendatasoft.com/api/explore/v2.1/catalog/datasets/annonces-commerciales/records?' + new URLSearchParams({ where: `registre like "${siren}"`, order_by: 'dateparution desc', limit: '20' }), { signal: AbortSignal.timeout(12_000) }) } catch { throw new Error('Le journal officiel ne répond pas. Réessaie plus tard.') }
  if (!r.ok) throw new Error(`Le journal officiel a répondu ${r.status}.`)
  const j = await r.json(), open = (v: unknown): any => { try { return typeof v === 'string' ? JSON.parse(v) : v ?? {} } catch { return {} } }; let capital: string | undefined, rcs: string | undefined
  const list = (j.results ?? []).filter((x: any) => /^https:\/\/www\.bodacc\.fr\//.test(x.url_complete ?? '')).map((x: any): Notice => {
    const p = open(x.listepersonnes).personne, who = (Array.isArray(p) ? p : [p]).find((y: any) => cleanId(y?.numeroImmatriculation?.numeroIdentification) === siren), m = Number(who?.capital?.montantCapital); if (!capital && m > 0) capital = `${m.toLocaleString('fr-FR')} ${who.capital.devise === 'EUR' || !who.capital.devise ? '€' : who.capital.devise}`; rcs ??= who?.numeroImmatriculation?.nomGreffeImmat
    const d = open(x.modificationsgenerales).descriptif ?? open(x.acte).descriptif ?? open(x.jugement).nature ?? (x.depot ? [open(x.depot).typeDepot, open(x.depot).dateCloture && `exercice clos le ${String(open(x.depot).dateCloture).split('-').reverse().join('/')}`].filter(Boolean).join(', ') : undefined)
    return { at: x.dateparution, what: x.familleavis_lib ?? 'Annonce', detail: typeof d === 'string' ? d.slice(0, 220) : undefined, court: x.tribunal ?? undefined, url: x.url_complete }
  })
  return { list, total: j.total_count ?? list.length, capital, rcs }
}
/** Fiche société à enregistrer, sans les informations seulement montrées */
export const toCompany = (f: Found, id: string, at: string): Company => { const { activity: _a, staff: _s, sites: _n, heads: _h, money: _m, marks: _k, hidden: _i, web: _w, ...x } = f; return { ...Object.fromEntries(Object.entries(x).filter(e => e[1] !== undefined && e[1] !== '')), name: f.name, id, createdAt: at } }
/** Un nom d'enseigne lisible : « DCR DESIGN SAS » devient « DCR Design » */
export const niceName = (s: string) => s.replace(/\s+\((.*)\)$/, '').replace(/\s+(SASU?|SARL|EURL|SCI|SA|EI)\.?$/i, '').split(' ').map(w => w.length > 3 && w === w.toUpperCase() ? w[0] + w.slice(1).toLowerCase() : w).join(' ').trim()
