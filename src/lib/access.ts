import type { Clear } from './vault.ts'
import type { Project, Secret, SecretType } from '../types.ts'
import { addDays, hostOf, safeUrl } from './logic.ts'

const kind = (s: Secret): SecretType => s.type ?? 'login'
const HUMAN: SecretType[] = ['login', 'bdd', 'social', 'mail']
/** Force d'un mot de passe, de 0 à 4, calculée sur l'appareil */
export function strength(v: string): { n: 0 | 1 | 2 | 3 | 4; label: string } {
  const pool = (/[a-z]/.test(v) ? 26 : 0) + (/[A-Z]/.test(v) ? 26 : 0) + (/\d/.test(v) ? 10 : 0) + (/[^A-Za-z0-9]/.test(v) ? 28 : 0)
  // Une suite répétée ou évidente ne compte presque pas
  const useful = v.replace(/(.)\1{2,}/g, '$1').replace(/0?123(?:4(?:5(?:6(?:7(?:89?)?)?)?)?)?|azerty|qwerty|password|motdepasse|soleil|bonjour|admin/gi, 'x').length, bits = useful * Math.log2(pool || 1)
  const n = !v ? 0 : bits < 36 ? 1 : bits < 60 ? 2 : bits < 85 ? 3 : 4
  return { n, label: ['', 'Trop faible', 'Moyen', 'Solide', 'Très solide'][n] }
}
export type Issue = { id: string; kind: 'vole' | 'expire' | 'court' | 'repete' | 'bientot' | 'vieux'; text: string; hard: boolean }
/** Ce qui affaiblit le coffre, le plus grave d'abord. Tout est lu sur l'appareil. */
export function checkup(rows: Secret[], clear: Record<string, Clear | null>, now: string, stolen: Record<string, number> = {}): { score: number | null; issues: Issue[] } {
  const out: Issue[] = [], same = new Map<string, Secret[]>()
  for (const s of rows) if (HUMAN.includes(kind(s)) && clear[s.id]?.password) { const k = clear[s.id]!.password; same.set(k, [...same.get(k) ?? [], s]) }
  for (const s of rows) {
    const pw = clear[s.id]?.password, t = kind(s)
    if (stolen[s.id]) out.push({ id: s.id, kind: 'vole', hard: true, text: `Déjà vu ${stolen[s.id].toLocaleString('fr-FR')} fois dans des fuites` })
    if (s.expires && s.expires < now) out.push({ id: s.id, kind: 'expire', hard: true, text: 'La date de renouvellement est passée' })
    else if (s.expires && s.expires <= addDays(now, 30)) out.push({ id: s.id, kind: 'bientot', hard: false, text: 'À renouveler dans le mois' })
    if (!pw) continue
    if (['login', 'bdd', 'social'].includes(t) && strength(pw).n < 2) out.push({ id: s.id, kind: 'court', hard: true, text: 'Mot de passe trop facile à deviner' })
    const twins = same.get(pw); if (twins && twins.length > 1 && twins.some(x => hostOf(clear[x.id]?.url) !== hostOf(clear[s.id]?.url) || x.net !== s.net || x.handle !== s.handle)) out.push({ id: s.id, kind: 'repete', hard: true, text: `Même mot de passe que ${twins.filter(x => x.id !== s.id).slice(0, 2).map(x => x.label).join(' et ')}` })
    if ((t === 'api' || t === 'ssh') && !s.expires && s.createdAt.slice(0, 10) < addDays(now, -365)) out.push({ id: s.id, kind: 'vieux', hard: false, text: 'Clé de plus d’un an' })
  }
  const rank: Issue['kind'][] = ['vole', 'expire', 'court', 'repete', 'bientot', 'vieux'], hard = new Set(out.filter(x => x.hard).map(x => x.id)), soft = new Set(out.filter(x => !x.hard && !hard.has(x.id)).map(x => x.id))
  return { score: rows.length ? Math.round(100 - (hard.size + soft.size * .3) / rows.length * 100) : null, issues: out.sort((a, b) => rank.indexOf(a.kind) - rank.indexOf(b.kind)) }
}
/** Cherche un mot de passe dans les fuites connues. Seuls les 5 premiers signes de son empreinte partent : le service ne peut pas le retrouver. */
export async function stolenCount(pw: string, get: typeof fetch = fetch): Promise<number> {
  const h = [...new Uint8Array(await crypto.subtle.digest('SHA-1', new TextEncoder().encode(pw)))].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase()
  const r = await get('https://api.pwnedpasswords.com/range/' + h.slice(0, 5), { headers: { 'Add-Padding': 'true' }, referrerPolicy: 'no-referrer', credentials: 'omit' }); if (!r.ok) throw new Error('Le service de contrôle ne répond pas. Réessaie dans un moment.')
  return +((await r.text()).split(/\r?\n/).find(l => l.startsWith(h.slice(5) + ':'))?.split(':')[1] ?? 0)
}

/** Lit un CSV, guillemets et retours à la ligne compris */
export function csvRows(src: string): string[][] {
  const s = src.replace(/^\ufeff/, ''), first = s.split(/\r?\n/, 1)[0], sep = [',', ';', '\t'].sort((a, b) => first.split(b).length - first.split(a).length)[0], out: string[][] = [[]]
  let v = '', q = false
  for (let i = 0; i < s.length; i++) { const c = s[i]
    if (q) { if (c === '"') { if (s[i + 1] === '"') { v += '"'; i++ } else q = false } else v += c }
    else if (c === '"' && !v) q = true
    else if (c === sep) { out[out.length - 1].push(v); v = '' }
    else if (c === '\n') { out[out.length - 1].push(v.replace(/\r$/, '')); v = ''; out.push([]) }
    else v += c }
  out[out.length - 1].push(v); return out.filter(r => r.some(x => x.trim()))
}
const HEADS: Record<string, RegExp> = { label: /^(name|title|titre|nom|account)$/, url: /^(url|website|site|login_?uri|web ?site|adresse)$/, login: /^(username|user|login|login_?username|identifiant|utilisateur)$/, mail: /^(email|e-mail)$/, password: /^(password|pass|login_?password|mot de passe)$/, note: /^(notes?|extra|comments?)$/ }
export type Found = { label: string; clear: Clear; projectId?: string; dup?: boolean }
/** Export de Chrome, Edge, Firefox, Safari, Bitwarden, 1Password, Dashlane ou LastPass */
export function importRows(text: string, projects: Project[], have: Clear[]): Found[] {
  const [head, ...rows] = csvRows(text), at = Object.fromEntries(Object.entries(HEADS).map(([k, re]) => [k, (head ?? []).findIndex(h => re.test(h.trim().toLowerCase()))])) as Record<string, number>
  if (at.password < 0) throw new Error('Ce fichier n’a pas de colonne « mot de passe ». Prends l’export CSV de ton navigateur ou de ton gestionnaire.')
  const seen = new Set(have.map(c => `${hostOf(c.url)}|${c.login ?? ''}|${c.password ?? ''}`)), out: Found[] = []
  for (const r of rows) {
    const g = (k: string) => at[k] < 0 ? '' : (r[at[k]] ?? '').trim(), password = at.password < 0 ? '' : r[at.password] ?? '', url = safeUrl(g('url').split(',')[0]) ?? '', login = g('login') || g('mail'); if (!password.trim()) continue
    const host = hostOf(url), key = `${host}|${login}|${password}`, p = host ? projects.find(x => { const h = hostOf(x.url); return h && (host === h || host.endsWith('.' + h)) }) : undefined
    out.push({ label: g('label') || host || login || 'Sans nom', clear: { ...(login && { login }), password, ...(url && { url }), ...(g('note') && { note: g('note') }) }, projectId: p?.id, ...(seen.has(key) && { dup: true }) }); seen.add(key)
  }
  return out
}
/** Services courants : nom, type, console, nom de la variable */
export const SERVICES: [string, SecretType, string, string?][] = [
  ['Stripe', 'api', 'https://dashboard.stripe.com/apikeys', 'STRIPE_SECRET_KEY'], ['DeepSeek', 'api', 'https://platform.deepseek.com/api_keys', 'DEEPSEEK_API_KEY'], ['OpenAI', 'api', 'https://platform.openai.com/api-keys', 'OPENAI_API_KEY'], ['Mistral', 'api', 'https://console.mistral.ai/api-keys', 'MISTRAL_API_KEY'], ['Brevo', 'api', 'https://app.brevo.com/settings/keys/api', 'BREVO_API_KEY'], ['Resend', 'api', 'https://resend.com/api-keys', 'RESEND_API_KEY'], ['Cloudflare', 'api', 'https://dash.cloudflare.com/profile/api-tokens', 'CLOUDFLARE_API_TOKEN'], ['GitHub', 'api', 'https://github.com/settings/tokens', 'GITHUB_TOKEN'],
  ['Vercel', 'login', 'https://vercel.com/login'], ['Netlify', 'login', 'https://app.netlify.com/login'], ['OVH', 'login', 'https://www.ovh.com/manager/'], ['Hostinger', 'login', 'https://hpanel.hostinger.com/'], ['IONOS', 'login', 'https://login.ionos.fr/'], ['Google', 'login', 'https://accounts.google.com/'], ['Amazon Seller', 'login', 'https://sellercentral.amazon.fr/'], ['PayPal', 'login', 'https://www.paypal.com/signin'], ['Impôts', 'login', 'https://cfspro.impots.gouv.fr/'], ['Urssaf', 'login', 'https://www.autoentrepreneur.urssaf.fr/'],
]
