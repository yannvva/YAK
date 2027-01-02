import { LANCER } from './poste.ts'
export type LocalRun = { script: string; running: boolean; url: string | null; code: number | null; startedAt: string; log: string[] }
export type LocalInfo = { name: string; version: string; scripts: string[]; installed: boolean; run: LocalRun | null; stack?: string[]; deps?: number; git: { /** dépôt GitHub du dossier */ repo?: string | null; branch: string; dirty: number; ahead: number | null; commits: { sha: string; msg: string; by: string; at: string }[] } | null }
const KEY = 'yvpro-lanceur'
/** Le code reste sur cet ordinateur : il n'est jamais envoyé */
export const localToken = () => { try { return localStorage.getItem(KEY) ?? '' } catch { return '' } }
export const saveLocalToken = (t: string) => { try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY) } catch { /* stockage indisponible */ } }
/** Un appel au lanceur, réponse brute : sert aussi à recevoir un texte au fil de l'eau */
async function knock(route: string, body: object, token: string, signal?: AbortSignal): Promise<Response> {
  let r: Response
  // Ouvert avec le fichier de démarrage : le lanceur répond à la même adresse que YAK
  try { r = await fetch((import.meta.env?.DEV ? '/__yak/l/' : 'http://127.0.0.1:4747/') + route, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(body), signal, ...(!import.meta.env?.DEV && { targetAddressSpace: 'loopback' }) } as RequestInit) }
  catch (e) { if ((e as Error).name === 'AbortError' || (e as Error).name === 'TimeoutError') throw e; if (import.meta.env?.DEV) { globalThis.dispatchEvent?.(new Event('yak-eteint')); throw new Error('YAK est arrêté sur cet ordinateur.') } throw new Error('Le lanceur ne répond pas. Ferme les fenêtres de YAK, relance « ' + LANCER + ' », et accepte l’accès au réseau local si le navigateur le demande.') }
  if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error ?? 'Le lanceur a refusé la demande')
  return r
}
export const localFlow = (route: 'ia', body: object, signal?: AbortSignal) => knock(route, body, localToken(), signal)
export async function local<T>(route: 'ping' | 'info' | 'start' | 'lancer' | 'stop' | 'mail' | 'ia' | 'site' | 'page' | 'image' | 'icone' | 'check' | 'diagnostic' | 'veille' | 'radar' | 'radar/journal' | 'radar/version' | 'radar/projet' | 'acces/chercher' | 'acces/lire' | 'copies/garder' | 'copies/liste' | 'copies/lire' | 'copies/ouvrir' | 'acces/liens' | 'acces/suivi' | 'acces/autos' | 'acces/detail' | 'apercu' | 'journal' | 'acces/fiche' | 'acces/lignes' | 'acces/stripe' | 'radar/ouvrir' | 'api' | 'abonnes' | 'pdf' | 'compte/start' | 'compte/frais' | 'compte/github' | 'compte/trouver' | 'compte/prendre' | 'mcp/start' | 'mcp/result' | 'mcp/tools' | 'mcp/call', body: object = {}, token = localToken(), signal: AbortSignal = AbortSignal.timeout(route === 'radar/projet' ? 330_000 : route === 'acces/lire' || route === 'acces/liens' || route === 'acces/suivi' || route === 'acces/autos' || route === 'acces/detail' || route === 'apercu' || route === 'acces/fiche' || route === 'acces/chercher' ? 180_000 : route === 'ia' ? 620_000 : route === 'compte/github' ? 180_000 : route.startsWith('compte/') || route === 'abonnes' ? 90_000 : route === 'mail' || route === 'pdf' || route === 'site' || route === 'page' || route === 'image' || route === 'icone' || route === 'check' || route === 'diagnostic' || route === 'veille' || route === 'radar' || route === 'radar/version' || route.startsWith('acces/') || route === 'api' || route.startsWith('mcp/') ? 90_000 : 15_000)): Promise<T> {
  return (await knock(route, body, token, signal)).json().catch(() => ({})) as Promise<T>
}
