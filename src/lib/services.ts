import type { Project } from '../types.ts'
import { parseRepo } from './github.ts'
import { hostOf, safeUrl } from './logic.ts'

/** Référence d'un projet Supabase, depuis son adresse, son tableau de bord ou la référence seule */
export function supabaseRef(s?: string) {
  const m = s?.trim().match(/^(?:https:\/\/)?([a-z0-9]{20})(?:\.supabase\.co.*)?$/) ?? s?.trim().match(/supabase\.com\/dashboard\/project\/([a-z0-9]{20})(?:\/|$|\?)/)
  return m?.[1]
}
/** Identifiant d'un dossier Google Drive, depuis son adresse */
export function driveId(s?: string) {
  const t = s?.trim() ?? '', m = t.match(/^https:\/\/drive\.google\.com\/(?:drive\/(?:u\/\d+\/)?folders\/|open\?id=)([\w-]{10,})/) ?? t.match(/^([\w-]{25,})$/)
  return m?.[1]
}
export const driveUrl = (id: string) => 'https://drive.google.com/drive/folders/' + id
/** Vrai seulement pour une clé faite pour le navigateur ; une clé secrète doit aller dans le coffre */
export function publicSupabaseKey(k: string) {
  if (/^sb_publishable_[\w-]+$/.test(k)) return true
  try { return JSON.parse(atob(k.split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).role === 'anon' } catch { return false }
}
const SB = 'https://supabase.com/dashboard/project/'
export const supabaseLinks = (ref: string): [string, string][] => [['Tableau de bord', SB + ref], ['Tables', `${SB}${ref}/editor`], ['Requêtes SQL', `${SB}${ref}/sql/new`], ['Utilisateurs', `${SB}${ref}/auth/users`], ['Fichiers', `${SB}${ref}/storage/buckets`], ['Clés API', `${SB}${ref}/settings/api-keys`]]
export async function supabaseHealth(ref: string, key: string, f: typeof fetch = fetch) {
  const t = Date.now()
  let r: Response
  try { r = await f(`https://${ref}.supabase.co/auth/v1/health`, { headers: { apikey: key }, cache: 'no-store', signal: AbortSignal.timeout(15_000) }) } catch { throw new Error('Supabase ne répond pas. Un projet gratuit inactif est peut-être en pause : ouvre le tableau de bord pour le relancer.') }
  if (r.status === 401 || r.status === 403) throw new Error('Supabase refuse cette clé. Vérifie la clé publique du projet.')
  if (!r.ok) throw new Error(`Supabase a répondu ${r.status}. Le projet est peut-être en pause ou en panne.`)
  return { version: String((await r.json().catch(() => ({}))).version ?? ''), ms: Date.now() - t }
}

export type DriveFile = { id: string; name: string; mimeType: string; modifiedTime?: string; webViewLink?: string }
export const FOLDER = 'application/vnd.google-apps.folder'
export async function driveFiles(folder: string, token: string, f: typeof fetch = fetch): Promise<DriveFile[]> {
  const q = new URLSearchParams({ q: `'${folder}' in parents and trashed = false`, fields: 'files(id,name,mimeType,modifiedTime,webViewLink)', orderBy: 'folder,name_natural', pageSize: '200', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' })
  let r: Response
  try { r = await f('https://www.googleapis.com/drive/v3/files?' + q, { headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(20_000) }) } catch { throw new Error('Google Drive ne répond pas.') }
  if (r.status === 401) throw new Error('expired')
  if (r.status === 403) throw new Error('Google Drive refuse l’accès. Active « Google Drive API » dans ton projet Google Cloud, puis réessaie.')
  if (r.status === 404) throw new Error('Dossier introuvable avec ce compte Google.')
  if (!r.ok) throw new Error(`Google Drive a répondu ${r.status}.`)
  return (await r.json()).files ?? []
}

export type Launch = { label: string; sub: string; url: string; kind: 'site' | 'admin' | 'code' | 'supabase' | 'drive' | 'link' }
/** Tout ce qu'on peut ouvrir directement depuis un projet */
export function launches(p: Project): Launch[] {
  const out: Launch[] = [], add = (kind: Launch['kind'], label: string, url?: string, sub?: string) => { if (url) out.push({ kind, label, url, sub: sub ?? hostOf(url) }) }
  const repo = parseRepo(p.repo), ref = supabaseRef(p.supabase), dr = driveId(p.drive)
  add('site', 'Site', safeUrl(p.url)); add('admin', 'Administration', safeUrl(p.admin))
  if (ref) add('supabase', 'Supabase', SB + ref, 'Tableau de bord')
  if (repo) { add('code', 'GitHub', 'https://github.com/' + repo, repo); add('code', 'Éditeur de code', 'https://github.dev/' + repo, 'Dans le navigateur') }
  if (dr) add('drive', 'Google Drive', driveUrl(dr), 'Dossier du projet')
  for (const l of p.links ?? []) add('link', l.label, safeUrl(l.url))
  return out
}
/** Ouvre un dossier local ou clone le dépôt dans VS Code */
export const vscodeFolder = (path?: string) => path?.trim() && (/^[A-Za-z]:[\\/]/.test(path.trim()) || path.trim().startsWith('/')) ? 'vscode://file/' + encodeURI(path.trim().replace(/\\/g, '/').replace(/^\//, '')).replace(/[?#]/g, encodeURIComponent) : undefined
export const vscodeClone = (repo: string) => 'vscode://vscode.git/clone?url=' + encodeURIComponent(`https://github.com/${repo}.git`)
