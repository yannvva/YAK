import type { DriveFile } from './services.ts'
export type Hit = DriveFile & { size?: string; parents?: string[] }
const F = 'nextPageToken,files(id,name,mimeType,modifiedTime,webViewLink,size,parents)'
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
const quote = (s: string) => s.replace(/\\/g, '\\\\').replace(/'/g, "\\'")
export async function driveList(token: string, o: { folder?: string; search?: string; recent?: boolean }, f: typeof fetch = fetch): Promise<Hit[]> {
  const q = o.search ? `name contains '${quote(o.search)}' and trashed = false` : o.recent ? "trashed = false and mimeType != 'application/vnd.google-apps.folder'" : `'${quote(o.folder ?? 'root')}' in parents and trashed = false`
  const out: Hit[] = []; let next = ''
  for (let turn = 0; turn < 5; turn++) {
  const r = await ask('?' + new URLSearchParams({ q, fields: F, orderBy: o.recent || o.search ? 'modifiedTime desc' : 'folder,name_natural', pageSize: o.recent ? '40' : '200', supportsAllDrives: 'true', includeItemsFromAllDrives: 'true', ...(next && { pageToken: next }) }), token, f), j = await r.json(); out.push(...j.files ?? []); next = j.nextPageToken ?? ''; if (!next || o.recent || o.search) break
  }
  return out
}
export const readable = (h: Hit) => /^application\/vnd\.google-apps\.(document|spreadsheet|presentation)$|^text\/|officedocument\.(wordprocessingml|spreadsheetml)/.test(h.mimeType)
/** Texte d'un document, ou fichier Office à lire dans le navigateur */
export async function driveText(h: Hit, token: string, f: typeof fetch = fetch): Promise<{ text: string } | { blob: Blob }> {
  if (+(h.size ?? 0) > 15_000_000) throw new Error('Fichier trop lourd, 15 Mo au maximum.')
  if (h.mimeType.startsWith('application/vnd.google-apps.')) return { text: await (await ask(`/${h.id}/export?mimeType=${encodeURIComponent(h.mimeType.endsWith('spreadsheet') ? 'text/csv' : 'text/plain')}`, token, f)).text() }
  const r = await ask(`/${h.id}?alt=media&supportsAllDrives=true`, token, f)
  return h.mimeType.startsWith('text/') ? { text: await r.text() } : { blob: await r.blob() }
}

/* ---------- Écriture : seulement quand tu cliques ---------- */
export const DRIVE_ALL = 'https://www.googleapis.com/auth/drive'
const F1 = 'id,name,mimeType,modifiedTime,webViewLink,size,parents'
async function send(url: string, token: string, init: RequestInit, f: typeof fetch): Promise<Response> {
  let r: Response; try { r = await f(url, { ...init, headers: { ...init.headers, authorization: 'Bearer ' + token } }) } catch { throw new Error('Google Drive ne répond pas.') }
  if (r.status === 401) throw new Error('expired'); if (r.status === 403) throw new Error('Google Drive refuse : tu n’as pas le droit de modifier ce fichier, ou l’espace est plein.'); if (r.status === 404) throw new Error('Introuvable avec ce compte Google.'); if (!r.ok) throw new Error(`Google Drive a répondu ${r.status}.`); return r
}
const API = 'https://www.googleapis.com/drive/v3/files', J = { 'content-type': 'application/json' }
export const driveFolder = async (token: string, name: string, parent = 'root', f: typeof fetch = fetch): Promise<Hit> => (await send(`${API}?supportsAllDrives=true&fields=${F1}`, token, { method: 'POST', headers: J, body: JSON.stringify({ name, mimeType: 'application/vnd.google-apps.folder', parents: [parent] }) }, f)).json()
/** Renomme, déplace ou met à la corbeille ; rien n'est effacé pour de bon */
export const drivePatch = async (token: string, id: string, o: { name?: string; trashed?: boolean; to?: string; from?: string }, f: typeof fetch = fetch): Promise<Hit> => (await send(`${API}/${id}?${new URLSearchParams({ supportsAllDrives: 'true', fields: F1, ...(o.to && { addParents: o.to, ...(o.from && { removeParents: o.from }) }) })}`, token, { method: 'PATCH', headers: J, body: JSON.stringify({ ...(o.name && { name: o.name }), ...(o.trashed !== undefined && { trashed: o.trashed }) }) }, f)).json()
/** Envoi en deux temps : Google donne une adresse, puis reçoit le fichier */
export async function driveUpload(token: string, file: Blob, name: string, parent = 'root', f: typeof fetch = fetch): Promise<Hit> {
  const type = file.type || 'application/octet-stream', r = await send(`https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&supportsAllDrives=true&fields=${F1}`, token, { method: 'POST', headers: { ...J, 'x-upload-content-type': type, 'x-upload-content-length': String(file.size) }, body: JSON.stringify({ name, parents: [parent] }) }, f), to = r.headers.get('location')
  if (!to?.startsWith('https://www.googleapis.com/')) throw new Error('Google Drive n’a pas ouvert l’envoi. Réessaie.'); return (await send(to, token, { method: 'PUT', headers: { 'content-type': type }, body: file }, f)).json()
}
export const driveBlob = async (token: string, id: string, f: typeof fetch = fetch): Promise<Blob> => (await ask(`/${id}?alt=media&supportsAllDrives=true`, token, f)).blob()
