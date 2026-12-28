export type LocalRun = { script: string; running: boolean; url: string | null; code: number | null; startedAt: string; log: string[] }
export type LocalInfo = { name: string; version: string; scripts: string[]; installed: boolean; run: LocalRun | null; git: { branch: string; dirty: number; ahead: number | null; commits: { sha: string; msg: string; by: string; at: string }[] } | null }
const KEY = 'yvpro-lanceur'
/** Le code reste sur cet ordinateur : il n'est pas envoyé dans Firebase */
export const localToken = () => { try { return localStorage.getItem(KEY) ?? '' } catch { return '' } }
export const saveLocalToken = (t: string) => { try { if (t) localStorage.setItem(KEY, t); else localStorage.removeItem(KEY) } catch { /* stockage indisponible */ } }
export async function local<T>(route: 'ping' | 'info' | 'start' | 'stop' | 'mail' | 'ia' | 'site' | 'api', body: object = {}, token = localToken(), signal: AbortSignal = AbortSignal.timeout(route === 'ia' ? 620_000 : route === 'mail' || route === 'site' || route === 'api' ? 90_000 : 15_000)): Promise<T> {
  let r: Response
  try { r = await fetch('http://127.0.0.1:4747/' + route, { method: 'POST', headers: { authorization: 'Bearer ' + token, 'content-type': 'application/json' }, body: JSON.stringify(body), signal, targetAddressSpace: 'loopback' } as RequestInit) }
  catch (e) { if ((e as Error).name === 'AbortError') throw e; throw new Error('Le lanceur ne répond pas. Ouvre « lanceur/demarrer.cmd » sur cet ordinateur et accepte la demande d’accès au réseau local.') }
  const j = await r.json().catch(() => ({}))
  if (!r.ok) throw new Error(j.error ?? 'Le lanceur a refusé la demande')
  return j
}
