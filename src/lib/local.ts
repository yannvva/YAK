export type LocalRun = { script: string; running: boolean; url: string | null; code: number | null; startedAt: string; log: string[] }
export type LocalInfo = { name: string; version: string; scripts: string[]; installed: boolean; run: LocalRun | null; stack?: string[]; deps?: number; git: { /** dépôt GitHub du dossier */ repo?: string | null; branch: string; dirty: number; ahead: number | null; commits: { sha: string; msg: string; by: string; at: string }[] } | null }
const KEY = 'yvpro-lanceur'
/** Le code reste sur cet ordinateur : il n'est jamais envoyé */
export const localToken = () => { try { return localStorage.getItem(KEY) ?? '' } catch { return '' } }
export const saveLocalToken = (t: string) => { try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY) } catch { /* stockage indisponible */ } }
export async function local<T>(route: 'ping' | 'info' | 'start' | 'stop' | 'mail' | 'ia' | 'site' | 'page' | 'image' | 'icone' | 'check' | 'api' | 'abonnes' | 'pdf' | 'compte/start' | 'compte/frais' | 'compte/github' | 'compte/trouver' | 'compte/prendre' | 'mcp/start' | 'mcp/result' | 'mcp/tools' | 'mcp/call', body: object = {}, token = localToken(), signal: AbortSignal = AbortSignal.timeout(route === 'ia' ? 620_000 : route === 'compte/github' ? 180_000 : route.startsWith('compte/') || route === 'abonnes' ? 90_000 : route === 'mail' || route === 'pdf' || route === 'site' || route === 'page' || route === 'image' || route === 'icone' || route === 'check' || route === 'api' || route.startsWith('mcp/') ? 90_000 : 15_000)): Promise<T> {
  let r: Response
  // Ouvert avec lancer-yak.cmd : le lanceur répond à la même adresse que YAK
  try { r = await fetch((import.meta.env?.DEV ? '/__yak/l/' : 'http://127.0.0.1:4747/') + route, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(body), signal, ...(!import.meta.env?.DEV && { targetAddressSpace: 'loopback' }) } as RequestInit) }
  catch (e) { if ((e as Error).name === 'AbortError') throw e; throw new Error('Le lanceur ne répond pas. Ferme les fenêtres noires de YAK, relance « lancer-yak.cmd », et accepte l’accès au réseau local si le navigateur le demande.') }
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error ?? 'Le lanceur a refusé la demande')
  return j
}
