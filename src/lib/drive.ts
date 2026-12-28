import type { DriveFile } from './services.ts'
export type Hit = DriveFile & { size?: string; parents?: string[] }
const F = 'files(id,name,mimeType,modifiedTime,webViewLink,size,parents)'
/** Requêtes en lecture seule vers Google Drive ; « expired » demande une nouvelle autorisation */
async function ask(path: string, token: string, f: typeof fetch): Promise<Response> {
  let r: Response
  try { r = await f('https://www.googleapis.com/drive/v3/files' + path, { headers: { authorization: 'Bearer ' + token }, signal: AbortSignal.timeout(25_000) }) } catch { throw new Error('Google Drive ne répond pas.') }
  if (r.status === 401) throw new Error('expired')
  if (r.status === 403) throw new Error('Google Drive refuse l’accès. Active « Google Drive API » dans ton projet Google Cloud, puis réessaie.')
  if (r.status === 404) throw new Error('Introuvable avec ce compte Google.')
  if (!r.ok) throw new Error(`Google Drive a répondu ${r.status}.`)
  return r
}
export const quote = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
export async function driveList(token: string, o: { folder?: string; search?: string; recent?: boolean }, f: typeof fetch = fetch): Promise<Hit[]> {
  const q = o.search ? `name contains '${quote(o.search)}' and trashed = false` : o.recent ? "trashed = false and mimeType != 'application/vnd.google-apps.folder'" : `'${quote(o.folder ?? 'root')}' in parents and trashed = false`
  const r = await ask('?' + new URLSearchParams({ q, fields: F, orderBy: o.recent || o.search ? 'modifiedTime desc' : 'folder,name_natural', pageSize: o.recent ? '40' : '200', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true' }), token, f)
  return (await r.json()).files ?? []
}
export const readable = (h: Hit) => /^application\/vnd\.google-apps\.(document|spreadsheet|presentation)$|^text\/|officedocument\.(wordprocessingml|spreadsheetml)/.test(h.mimeType)
/** Texte d'un document, ou fichier Office à lire dans le navigateur */
export async function driveText(h: Hit, token: string, f: typeof fetch = fetch): Promise<{ text: string } | { blob: Blob }> {
  if (+(h.size ?? 0) > 15_000_000) throw new Error('Fichier trop lourd, 15 Mo au maximum.')
  if (h.mimeType.startsWith('application/vnd.google-apps.')) return { text: await (await ask(`/${h.id}/export?mimeType=${encodeURIComponent(h.mimeType.endsWith('spreadsheet') ? 'text/csv' : 'text/plain')}`, token, f)).text() }
  const r = await ask(`/${h.id}?alt=media&supportsAllDrives=true`, token, f)
  return h.mimeType.startsWith('text/') ? { text: await r.text() } : { blob: await r.blob() }
}
