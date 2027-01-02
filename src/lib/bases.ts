import type { Base, Data } from '../types.ts'

/** Bases de données des projets : lues, jamais modifiées. YAK garde les noms de tables et les nombres de lignes, jamais le contenu. */
export const baseId = (kind: Base['kind'], ref: string) => `db-${kind}-${ref}`
export const keySecret = (ref: string) => 'cx-base-' + ref
export const directSecret = (ref: string) => 'cx-direct-' + ref
export const FIRE_SECRET = 'cx-firebase'
export type Linked = Base & { id: string; projectId: string; at: string; error?: string; /** clé présente dans le coffre, jamais encore lue */ fresh?: boolean }
export function basesOf(d: Pick<Data, 'sync' | 'secrets'>): Linked[] {
  const l = d.sync.flatMap((s): Linked[] => s.base ? [{ ...s.base, id: s.id, projectId: s.projectId, at: s.at, error: s.error }] : []), seen = new Set(l.map(x => x.ref))
  // Après une restauration, le lien revient du coffre
  return [...l, ...d.secrets.filter(s => s.id.startsWith('cx-direct-') && !seen.has(s.id.slice(10))).map((s): Linked => ({ kind: 'direct', ref: s.id.slice(10), name: s.label.replace(/^Base directe, /, ''), tables: [], total: 0, log: [], id: baseId('direct', s.id.slice(10)), projectId: s.projectId ?? '', at: s.createdAt, fresh: true })), ...d.secrets.filter(s => s.id.startsWith('cx-base-') && !seen.has(s.id.slice(8))).map((s): Linked => ({ kind: 'cle', ref: s.id.slice(8), name: s.label.replace(/^Base de données, /, ''), tables: [], total: 0, log: [], id: baseId('cle', s.id.slice(8)), projectId: s.projectId ?? '', at: s.createdAt, fresh: true }))]
}
export type Table = Base['tables'][number]
/** Nouvelle lecture : un relevé par jour, trente au plus */
export function noted(old: Base | undefined, x: Pick<Base, 'kind' | 'ref' | 'name'> & Partial<Base>, tables: Table[], day: string): Base {
  const total = tables.reduce((n, t) => n + t.r, 0), log = [...(old?.log ?? []).filter(l => l[0] !== day), [day, total] as [string, number]].slice(-30); return { ...old, ...x, tables: [...tables].sort((a, b) => b.r - a.r || a.n.localeCompare(b.n)).slice(0, 200), total, log }
}
/** Ce qui a changé depuis le relevé d'avant */
export const moved = (b: Pick<Base, 'log'>) => { const [a, z] = b.log.slice(-2); return z ? { by: z[1] - a[1], since: a[0] } : null }

// ———— Supabase, par ton compte ————
/** Compte exact jusqu'à 200 000 lignes, estimation au-delà ; les comptes utilisateurs de la connexion sont comptés à part */
export const SQL_TABLES = `select c.relname as n, case when coalesce(s.n_live_tup, 0) > 200000 then s.n_live_tup else (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', ns.nspname, c.relname), false, true, '')))[1]::text::bigint end as r, coalesce(s.n_live_tup, 0) > 200000 as about, not c.relrowsecurity as open from pg_class c join pg_namespace ns on ns.oid = c.relnamespace left join pg_stat_user_tables s on s.relid = c.oid where ns.nspname = 'public' and c.relkind in ('r', 'p') and not c.relispartition order by 1 limit 200`
export const SQL_USERS = 'select count(*) as r from auth.users'
export const sqlRows = (t: string, n = 20) => `select * from public."${t.replace(/"/g, '""')}" limit ${n}`
/** Le service entoure le résultat d'un avertissement : on ne garde que le tableau */
export function rowsIn(text: string): Record<string, unknown>[] {
  let t = text; try { const j = JSON.parse(text); if (Array.isArray(j)) return j; if (typeof j?.result === 'string') t = j.result; else if (Array.isArray(j?.result)) return j.result } catch { /* texte entouré */ }
  const box = [...t.matchAll(/<untrusted-data-[\w-]+>([\s\S]*?)<\/untrusted-data-[\w-]+>/g)].map(m => m[1]).at(-1) ?? t, a = box.search(/\[\s*[{\]]/), b = box.lastIndexOf(']'); if (a < 0 || b < a) throw new Error('Réponse illisible de la base')
  try { return JSON.parse(box.slice(a, b + 1)) } catch { throw new Error('Réponse trop longue ou illisible') }
}
export const tablesIn = (l: Record<string, unknown>[]): Table[] => l.flatMap(x => typeof x.n === 'string' ? [{ n: x.n.slice(0, 120), r: Math.max(0, Number(x.r) || 0), ...(x.about === true && { about: true }), ...(x.open === true && { open: true }) }] : [])

// ———— Firebase, par ton compte Google ————
const FS = 'https://firestore.googleapis.com/v1/projects/', A = 'https://www.googleapis.com/auth/'
export const FIRE_SCOPES = [A + 'firebase.readonly', A + 'datastore']
export const FIRE_APIS = 'https://console.cloud.google.com/flows/enableapi?apiid=firebase.googleapis.com,firestore.googleapis.com'
type F = typeof fetch
async function goo(url: string, token: string, body: unknown, f: F) {
  let r: Response; try { r = await f(url, { method: body ? 'POST' : 'GET', signal: AbortSignal.timeout(30_000), headers: { authorization: 'Bearer ' + token, ...(body ? { 'content-type': 'application/json' } : {}) }, ...(body ? { body: JSON.stringify(body) } : {}) }) } catch { throw new Error('Google ne répond pas. Vérifie ta connexion Internet.') }
  const j = await r.json().catch(() => null), m = String((Array.isArray(j) ? j[0] : j)?.error?.message ?? ''); if (r.ok) return j
  throw new Error(r.status === 401 ? 'Connexion Google expirée. Reconnecte Firebase.' : /has not been used|disabled/i.test(m) ? 'Active les deux services Google (Firebase et Firestore), puis réessaie.' : r.status === 404 || /does not exist/i.test(m) ? 'Ce projet Firebase n’a pas de base Firestore.' : r.status === 403 ? 'Ce compte Google n’a pas accès à cette base.' : `Google a répondu ${r.status}`)
}
export async function fireProjects(token: string, f: F = fetch): Promise<{ id: string; name: string }[]> { const j = await goo('https://firebase.googleapis.com/v1beta1/projects?pageSize=100', token, null, f); return (j?.results ?? []).map((x: any) => ({ id: String(x.projectId), name: String(x.displayName || x.projectId) })) }
export async function fireTables(token: string, id: string, f: F = fetch): Promise<Table[]> {
  const base = `${FS}${encodeURIComponent(id)}/databases/(default)/documents`, names: string[] = []; let pageToken = ''
  do { const j = await goo(base + ':listCollectionIds', token, { pageSize: 100, ...(pageToken && { pageToken }) }, f); names.push(...(j?.collectionIds ?? [])); pageToken = j?.nextPageToken ?? '' } while (pageToken && names.length < 100)
  const out: Table[] = []; for (let i = 0; i < names.length; i += 6) out.push(...await Promise.all(names.slice(i, i + 6).map(async n => { const j = await goo(base + ':runAggregationQuery', token, { structuredAggregationQuery: { structuredQuery: { from: [{ collectionId: n }] }, aggregations: [{ alias: 'n', count: {} }] } }, f); return { n, r: Number((Array.isArray(j) ? j[0] : j)?.result?.aggregateFields?.n?.integerValue ?? 0) } })))
  return out
}
const plain = (v: any): unknown => !v || 'nullValue' in v ? null : 'mapValue' in v ? Object.fromEntries(Object.entries(v.mapValue.fields ?? {}).map(([k, x]) => [k, plain(x)])) : 'arrayValue' in v ? (v.arrayValue.values ?? []).map(plain) : 'integerValue' in v ? Number(v.integerValue) : Object.values(v)[0]
export async function fireRows(token: string, id: string, table: string, f: F = fetch) { const j = await goo(`${FS}${encodeURIComponent(id)}/databases/(default)/documents/${encodeURIComponent(table)}?pageSize=20`, token, null, f); return (j?.documents ?? []).map((d: any) => ({ id: String(d.name).split('/').pop(), ...Object.fromEntries(Object.entries(d.fields ?? {}).map(([k, v]) => [k, plain(v)])) })) as Record<string, unknown>[] }

// ———— Par une clé générée, sur n'importe quel site ————
/** Clé de 256 bits. Le site n'en garde que l'empreinte : la lire ne permet pas de se connecter. */
export const newKey = () => 'yak_' + btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(32)))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const print256 = async (k: string) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(k)))].map(x => x.toString(16).padStart(2, '0')).join('')
/** Adresse https, ou l'ordinateur lui-même pour essayer */
export function linkUrl(s: string): string | undefined { try { const u = new URL(/^https?:\/\//i.test(s.trim()) ? s.trim() : 'https://' + s.trim()); if (u.username || u.password || u.hash) return; return u.protocol === 'https:' || /^(localhost|127\.0\.0\.1)$/.test(u.hostname) ? u.href : undefined } catch { return } }
export async function askSite(url: string, key: string, body: object, f: F = fetch): Promise<any> {
  let r: Response; try { r = await f(url, { method: 'POST', signal: AbortSignal.timeout(30_000), redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer', headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key }, body: JSON.stringify(body) }) } catch { throw new Error('Pas de réponse à cette adresse. Vérifie que le fichier est bien en ligne.') }
  const j = await r.json().catch(() => null)
  if (r.status === 401) throw new Error(j?.yak ? 'Clé refusée : le fichier en ligne contient une autre clé. Remets le dernier fichier.' : 'Accès bloqué avant le fichier. Sur Supabase, coupe « Verify JWT » pour cette fonction.')
  if (r.status === 404) throw new Error('Rien à cette adresse : le fichier n’est pas en ligne, ou l’adresse est différente.'); if (!r.ok) throw new Error(j?.erreur ? `Le site répond : ${String(j.erreur).slice(0, 200)}` : `Le site a répondu ${r.status}`); if (j?.yak !== 1) throw new Error('Cette adresse répond, mais ce n’est pas le fichier YAK.'); return j
}
export const siteTables = (j: any): Table[] => tablesIn(Array.isArray(j?.tables) ? j.tables.slice(0, 200) : [])

/** Colonnes jamais montrées, même si le site les envoie */
const SECRET = /pass|mdp|secret|token|jeton|hash|salt|otp|api_?key|private|iban|bic|card|carte_|cvv|stripe_/i
export const hidden = (k: string) => SECRET.test(k)
export const cell = (k: string, v: unknown): string => hidden(k) ? '••••••' : v === null || v === undefined ? '' : typeof v === 'object' ? JSON.stringify(v).slice(0, 120) : String(v).slice(0, 160)
/** Réglages et séances : on compte, on n'ouvre pas */
export const closed = (t: string) => /(^|_)(options|usermeta|sessions?|configuration|secrets?|vault|tokens?|api_keys|webservice_account|employee|coffre)$/i.test(t)
