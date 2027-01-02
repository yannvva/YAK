import type { Commit, Ref, RepoState, Scores } from '../types.ts'

/*
 * Lecture directe de GitHub depuis le navigateur. Aucune écriture : seuls des GET sont envoyés.
 * Le jeton vient du coffre et ne part que vers api.github.com.
 */
const API = 'https://api.github.com'
/** Page GitHub qui prépare un jeton limité à la lecture, valable 90 jours */
export const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new?' + new URLSearchParams({ name: 'YAK lecture', description: 'Lecture seule pour YAK', expires_in: '90', metadata: 'read', contents: 'read', actions: 'read', issues: 'read', pull_requests: 'read', deployments: 'read' })

/** Accepte « moi/site », une adresse https ou git@ ; renvoie moi/site */
export function parseRepo(s?: string): string | undefined {
  const m = s?.trim().match(/^(?:https?:\/\/(?:www\.)?github\.com\/|git@github\.com:|ssh:\/\/git@github\.com\/)?([\w-]+)\/([\w.-]+?)(?:\.git)?(?:\/.*)?$/i)
  return m && m[2] !== '.' && m[2] !== '..' ? `${m[1]}/${m[2]}` : undefined
}
class GitHubError extends Error {}
type Get = typeof fetch
async function get(path: string, token?: string, f: Get = fetch): Promise<any> {
  let r: Response
  try { r = await f(API + path, { headers: { accept: 'application/vnd.github+json', ...(token && { authorization: 'Bearer ' + token }) }, cache: 'no-cache', signal: AbortSignal.timeout(20_000) }) } catch { throw new GitHubError('GitHub ne répond pas. Vérifie ta connexion.') }
  if (r.ok) return r.json()
  if (r.status === 401) throw new GitHubError('GitHub refuse le jeton : il a expiré ou a été supprimé. Crée-en un nouveau dans Réglages.')
  if ((r.status === 403 || r.status === 429) && r.headers.get('x-ratelimit-remaining') === '0') throw new GitHubError(`Limite d’appels GitHub atteinte, elle repart à ${new Date(+(r.headers.get('x-ratelimit-reset') ?? 0) * 1000).toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}.${token ? '' : ' Avec un jeton, la limite est bien plus haute.'}`)
  if (r.status === 404) throw new GitHubError('Dépôt introuvable. S’il est privé, relie un jeton qui y a accès.')
  throw new GitHubError(`GitHub a répondu ${r.status}.`)
}
const WEEK = 7 * 864e5, line = (s: string) => s.split('\n')[0].slice(0, 140)
/** Commits par semaine sur n semaines, la plus récente en dernier */
function perWeek(dates: string[], now: number, n = 12) {
  const w = Array<number>(n).fill(0)
  for (const d of dates) { const i = n - 1 - Math.floor((now - new Date(d).getTime()) / WEEK); if (i >= 0 && i < n) w[i]++; else if (i === n) w[n - 1]++ }
  return w
}
export async function readRepo(repo: string, token?: string, f: Get = fetch, now = Date.now()): Promise<RepoState> {
  const p = '/repos/' + repo, r = await get(p, token, f)
  // Un droit manquant ou une fonction désactivée ne bloque pas le reste : la rubrique vaut null
  const opt = (path: string) => get(p + path, token, f).catch(() => null)
  const since = new Date(now - 12 * WEEK).toISOString()
  const [recent, pulls, issues, branches, runs, release, deps, langs] = await Promise.all([opt('/commits?per_page=100&since=' + since), opt('/pulls?state=open&per_page=20'), r.has_issues ? opt('/issues?state=open&per_page=30') : [], opt('/branches?per_page=30'), opt('/actions/runs?per_page=10'), opt('/releases/latest'), opt('/deployments?per_page=1'), opt('/languages')])
  const list: any[] = recent?.length ? recent : await opt('/commits?per_page=8') ?? []
  const commit = (c: any): Commit => ({ sha: c.sha.slice(0, 7), msg: line(c.commit.message), by: c.author?.login ?? c.commit.author?.name ?? 'Inconnu', at: c.commit.committer?.date ?? c.commit.author?.date, url: c.html_url })
  const ref = (x: any): Ref => ({ n: x.number, title: line(x.title), by: x.user?.login ?? '', at: x.created_at, url: x.html_url, ...(x.draft && { draft: true }) })
  const toRun = (x: any) => ({ name: x.name ?? 'Tests', status: x.status, result: x.conclusion, at: x.updated_at, url: x.html_url, branch: x.head_branch }), all: any[] = runs?.workflow_runs ?? [], run = all.find(x => x.head_branch === r.default_branch) ?? all[0], bytes = Object.entries((langs ?? {}) as Record<string, number>), sum = bytes.reduce((n, x) => n + x[1], 0) || 1, who = new Map<string, number>(); for (const c of list) { const n = commit(c).by; who.set(n, (who.get(n) ?? 0) + 1) }
  const dep = deps?.[0], st = dep && (await opt(`/deployments/${dep.id}/statuses?per_page=1`))?.[0]
  return {
    repo: r.full_name, url: r.html_url, private: r.private, branch: r.default_branch, language: r.language ?? undefined, pushedAt: r.pushed_at,
    commits: list.slice(0, 20).map(commit), weeks: perWeek((recent ?? []).map((c: any) => commit(c).at), now), more: recent?.length === 100,
    pulls: pulls && pulls.map(ref), issues: issues && issues.filter((x: any) => !x.pull_request).map(ref), branches: branches && branches.map((b: any) => b.name),
    run: run ? toRun(run) : null, runs: all.slice(0, 6).map(toRun), langs: bytes.slice(0, 6).map(([n, b]): [string, number] => [n, Math.round(b / sum * 1000) / 10]), authors: [...who].sort((a, b) => b[1] - a[1]).slice(0, 5), desc: r.description ?? undefined, home: r.homepage || undefined, kb: r.size, license: r.license?.spdx_id && r.license.spdx_id !== 'NOASSERTION' ? r.license.spdx_id : undefined,
    release: release ? { tag: release.tag_name, at: release.published_at, url: release.html_url } : null,
    deploy: dep ? { env: dep.environment, state: st?.state ?? 'pending', at: st?.created_at ?? dep.created_at, url: st?.environment_url || undefined } : null,
  }
}
export type Entry = { name: string; path: string; dir: boolean; size: number }
/** Contenu d'un dossier du dépôt, dossiers d'abord */
export async function listDir(repo: string, path = '', token?: string, f: Get = fetch): Promise<Entry[]> { const r = await get(`/repos/${repo}/contents/${path.split('/').filter(Boolean).map(encodeURIComponent).join('/')}`, token, f); return (Array.isArray(r) ? r : []).map((x: any): Entry => ({ name: x.name, path: x.path, dir: x.type === 'dir', size: x.size ?? 0 })).sort((a: Entry, b: Entry) => +b.dir - +a.dir || a.name.localeCompare(b.name)) }
export type CommitDetail = { sha: string; msg: string; by: string; at: string; url: string; add: number; del: number; files: { name: string; add: number; del: number; state: string; patch?: string }[] }
export async function readCommit(repo: string, sha: string, token?: string, f: Get = fetch): Promise<CommitDetail> { const c = await get(`/repos/${repo}/commits/${encodeURIComponent(sha)}`, token, f); return { sha: c.sha.slice(0, 7), msg: c.commit.message, by: c.author?.login ?? c.commit.author?.name ?? 'Inconnu', at: c.commit.committer?.date ?? c.commit.author?.date, url: c.html_url, add: c.stats?.additions ?? 0, del: c.stats?.deletions ?? 0, files: (c.files ?? []).slice(0, 100).map((x: any) => ({ name: x.filename, add: x.additions, del: x.deletions, state: x.status, patch: typeof x.patch === 'string' ? x.patch.slice(0, 20_000) : undefined })) } }
export type RepoLine = { repo: string; pushedAt: string; private: boolean; description?: string; homepage?: string; language?: string; issues?: number; archived?: boolean }
export async function myRepos(token: string, f: Get = fetch): Promise<RepoLine[]> {
  const out: RepoLine[] = []
  for (let page = 1; page <= 5; page++) {
    const l = await get(`/user/repos?per_page=100&sort=pushed&page=${page}`, token, f)
    out.push(...l.map((r: any) => ({ repo: r.full_name, pushedAt: r.pushed_at, private: r.private, description: r.description ?? undefined, homepage: r.homepage || undefined, language: r.language ?? undefined, issues: r.open_issues_count || undefined, archived: r.archived || undefined })))
    if (l.length < 100) break
  }
  return out
}
export const whoAmI = async (token: string, f: Get = fetch): Promise<string> => (await get('/user', token, f)).login

/** Mesure Google PageSpeed sur mobile ; notes sur 100 */
export async function measure(url: string, key?: string, f: Get = fetch): Promise<Scores> {
  const q = new URLSearchParams({ url, strategy: 'mobile' })
  for (const c of ['performance', 'accessibility', 'best-practices', 'seo']) q.append('category', c)
  if (key) q.set('key', key)
  let r: Response
  try { r = await f('https://www.googleapis.com/pagespeedonline/v5/runPagespeed?' + q, { signal: AbortSignal.timeout(90_000) }) } catch { throw new Error('La mesure n’a pas abouti. Réessaie dans un moment.') }
  if (r.status === 429) throw new Error(key ? 'Quota PageSpeed atteint pour aujourd’hui.' : 'Google limite les mesures sans clé. Ajoute une clé PageSpeed dans Réglages.')
  if (r.status === 400 || r.status === 403) throw new Error(key ? 'Google refuse la mesure : vérifie la clé PageSpeed et l’adresse du site.' : 'Google n’a pas pu ouvrir ce site.')
  if (!r.ok) throw new Error('Google n’a pas pu mesurer ce site.')
  const c = (await r.json()).lighthouseResult?.categories ?? {}, n = (k: string) => Math.round((c[k]?.score ?? 0) * 100)
  if (!c.performance) throw new Error('Google n’a pas renvoyé de résultat.')
  return { url, performance: n('performance'), accessibility: n('accessibility'), practices: n('best-practices'), seo: n('seo') }
}

/** Fiche publique d'un dépôt, pour la bibliothèque */
export async function repoCard(repo: string, token?: string, f: Get = fetch) { const r = await get('/repos/' + repo, token, f); return { repo: String(r.full_name), desc: r.description ? String(r.description).slice(0, 300) : undefined, stars: Number(r.stargazers_count ?? 0), lang: r.language ?? undefined, pushedAt: r.pushed_at as string } }
/** Les SKILL.md d'un dépôt, 200 au maximum */
export async function skillFiles(repo: string, under?: string, token?: string, f: Get = fetch): Promise<string[]> { const r = await get(`/repos/${repo}/git/trees/HEAD?recursive=1`, token, f); return (r.tree ?? []).filter((x: any) => x.type === 'blob' && /(^|\/)SKILL\.md$/i.test(x.path) && (!under || x.path === under || x.path.startsWith(under.replace(/\/?SKILL\.md$/i, '') + '/'))).map((x: any) => String(x.path)).slice(0, 200) }
/** Les SKILL.md d'un dépôt avec leur empreinte, ou un seul fichier .md désigné */
export async function skillTree(repo: string, under?: string, token?: string, f: Get = fetch): Promise<{ list: { path: string; sha: string; extra: boolean; /** documents annexes, non repris */ docs: number }[]; cut: boolean }> { const r = await get(`/repos/${repo}/git/trees/HEAD?recursive=1`, token, f), all = (r.tree ?? []).filter((x: any) => x.type === 'blob'), one = under && /\.md$/i.test(under) && !/SKILL\.md$/i.test(under) ? all.filter((x: any) => x.path === under) : all.filter((x: any) => /(^|\/)SKILL\.md$/i.test(x.path) && !/(^|\/)(node_modules|test|tests|fixtures)\//.test(x.path) && (!under || x.path === under || x.path.startsWith(under.replace(/\/?SKILL\.md$/i, '') + '/'))); return { list: one.slice(0, 300).map((x: any) => ({ path: String(x.path), sha: String(x.sha), extra: all.some((y: any) => y.path !== x.path && y.path.startsWith(x.path.replace(/[^/]*$/, '')) && /\.(py|m?js|ts|sh)$/.test(y.path)), docs: all.filter((y: any) => y.path !== x.path && /SKILL\.md$/i.test(x.path) && x.path.includes('/') && y.path.startsWith(x.path.replace(/[^/]*$/, '')) && /\.md$/i.test(y.path)).length })), cut: !!r.truncated || one.length > 300 } }
/** Texte d'un fichier public, sans entamer le quota de GitHub ; par l'API si c'est refusé */
export async function rawFile(repo: string, path: string, token?: string, f: Get = fetch): Promise<string> { try { const r = await f(`https://raw.githubusercontent.com/${repo}/HEAD/${path.split('/').map(encodeURIComponent).join('/')}`, { signal: AbortSignal.timeout(15_000) }); if (r.ok) { const t = await r.text(); if (t.length < 300_000) return t } } catch { /* bloqué : par l'API */ } return textFile(repo, path, token, f) }
export async function textFile(repo: string, path: string, token?: string, f: Get = fetch): Promise<string> { const r = await get(`/repos/${repo}/contents/${path.split('/').map(encodeURIComponent).join('/')}`, token, f); if (r.encoding !== 'base64' || r.size > 300_000) throw new GitHubError('Ce fichier est trop lourd ou illisible.'); return new TextDecoder().decode(Uint8Array.from(atob(r.content.replace(/\s/g, '')), c => c.charCodeAt(0))) }
