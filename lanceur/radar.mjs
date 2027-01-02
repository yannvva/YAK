/* Le radar : tout ce qui travaille sur cet ordinateur. Programmes en marche rangés par dossier de projet, ports ouverts, journaux, et dossiers de code présents sur le disque.
   Il lit seulement, n'arrête rien et n'envoie rien. Les mots de passe visibles dans une commande ou un journal sont masqués avant d'atteindre la page. */
import { execFile } from 'node:child_process'
import { existsSync, openSync, closeSync, readSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, sep } from 'node:path'
import * as D from './depot.mjs'
import { isExpo, live as liveApp, outside, sheet } from './appli.mjs'

/** lsof et ps répondent parfois « erreur » tout en donnant leur liste : on garde ce qui est lu */
const cmd = (f, a, ms = 8000) => new Promise(ok => { try { execFile(f, a, { timeout: ms, windowsHide: true, maxBuffer: 2e7, env: { ...process.env, LC_ALL: 'C' } }, (e, o) => ok(e?.code === 'ENOENT' ? null : String(o ?? ''))) } catch { ok(null) } })
const ANSI = /\x1b\[[0-9;?]*[ -/]*[@-~]/g
/** Masque clés, jetons et mots de passe */
export const hide = s => String(s).replace(/([a-z][a-z0-9+.-]*:\/\/[^\s:/@]*):[^\s@/]+@/gi, '$1:•••@').replace(/\b(sk|pk|rk|whsec|sb_secret|sb_publishable|gh[pousr]|github_pat|xox[abp]|gsk|nf[a-z]|ya29|AIza)([-_.]?)[\w-]{12,}/g, '$1$2•••').replace(/\beyJ[\w-]{8,}\.[\w-]+(\.[\w-]*)?/g, 'eyJ•••').replace(/\b(bearer|basic)\s+[\w.~+/=-]{8,}/gi, '$1 •••').replace(/((?:[\w-]*(?:pass(?:word|wd)?|secret|token|api[-_]?key|access[-_]?key|private[-_]?key|cookie|mot de passe))["']?\s*[=:]\s*|--?(?:password|token|secret|api-?key)\s+)(["']?)[^\s"',;&}]{3,}/gi, '$1$2•••')
const MARK = ['.git', 'package.json', 'start.sh', 'pyproject.toml', 'requirements.txt', 'Cargo.toml', 'go.mod', 'composer.json', 'Gemfile', 'docker-compose.yml', 'compose.yaml', 'deno.json', 'Package.swift', 'pubspec.yaml']
const marks = d => MARK.some(m => existsSync(join(d, m)))
/** Dossier du projet où travaille un programme : le dépôt Git s'il existe, sinon le dossier marqué le plus proche */
export function rootOf(dir, home) {
  let near = null; if (!dir.startsWith(home + sep)) return null; const rel = dir.slice(home.length + 1).split(sep); if (rel.some(x => x.startsWith('.') || x === 'node_modules') || rel[0] === 'Library' || rel[0] === 'Applications') return null
  for (let d = dir; d.length > home.length; d = dirname(d)) { if (existsSync(join(d, '.git'))) return d; if (!near && marks(d)) near = d } return near
}
/** Lignes « champ + valeur » de lsof -F, une entrée par fichier ouvert */
export function fields(t) { const out = []; let p = {}; for (const l of (t ?? '').split('\n')) { if (!l) continue; const k = l[0], v = l.slice(1); if (k === 'p') p = { pid: +v }; else if (k === 'c') p.cmd = v; else if (k === 'f') out.push({ ...p, fd: v }); else if (out.length && out.at(-1).pid === p.pid) out.at(-1)[k] = v } return out }
const KIND = [[/\b(vite|next(-server)?|nuxt|astro|webpack|parcel|react-scripts|ng serve|remix|svelte-kit|turbo)\b/i, 'Site en développement'], [/\b(uvicorn|gunicorn|flask|django|manage\.py|fastapi|streamlit)\b/i, 'Serveur Python'], [/\b(postgres|mysqld|mongod|redis-server|supabase)\b/i, 'Base de données'], [/\b(claude|codex|cursor-agent|aider|gemini|opencode)\b/i, 'Agent de code'], [/\b(jest|vitest|playwright|pytest|cypress)\b/i, 'Tests'], [/\b(tsc|esbuild|rollup|cargo|gradle|xcodebuild|make)\b/i, 'Construction'], [/\b(ffmpeg|remotion|blender)\b/i, 'Rendu vidéo'], [/\b(ollama|llama|vllm|mlx|comfyui)\b/i, 'IA locale'], [/\bnode\b|\bbun\b|\bdeno\b/i, 'Programme Node'], [/\bpython[\d.]*\b/i, 'Programme Python'], [/\b(ruby|php|java|go|beam)\b/i, 'Programme']]
const SHELL = /^-?(?:\/\S*\/)?(zsh|bash|sh|fish|login|tmux|screen|less|vim?|nano|ssh|tail|git|lsof|ps)$/
export const kindOf = c => KIND.find(([r]) => r.test(c))?.[1] ?? 'Programme'
const BAD = /\b(error|erreur|fatal|exception|traceback|econnrefused|eaddrinuse|unhandled|panic|failed|échec)\b/i, FINE = /\b0 (errors?|erreurs?|failed)\b|no errors?\b|errors?: 0\b/i
export const faulty = l => BAD.test(l) && !FINE.test(l)
/** Fin d'un journal, sans charger tout le fichier */
export function tail(file, max = 200, bytes = 96_000) {
  const s = statSync(file); if (!s.isFile()) throw new Error('Ce journal n’est pas un fichier'); const n = Math.min(bytes, s.size), b = Buffer.alloc(n), fd = openSync(file, 'r'); try { readSync(fd, b, 0, n, s.size - n) } finally { closeSync(fd) }
  const l = b.toString('utf8').replace(ANSI, '').split(/\r?\n|\r/); if (n < s.size) l.shift(); return { at: s.mtime.toISOString(), size: s.size, lines: l.filter(x => x.trim()).slice(-max).map(x => hide(x.slice(0, 600))) }
}
const LOGDIR = ['', 'logs', 'log', 'tmp', 'data', 'data/logs', '.next', 'var/log', 'storage/logs']
/** Journaux écrits dans le dossier d'un projet, du plus récent au plus ancien */
export function logsIn(dir) { const out = []; for (const d of LOGDIR) try { for (const e of readdirSync(join(dir, d), { withFileTypes: true }).slice(0, 400)) if (e.isFile() && /\.(log|out|err)$/i.test(e.name)) { const f = join(dir, d, e.name), s = statSync(f); if (s.size) out.push({ file: f, at: s.mtime.toISOString(), size: s.size }) } } catch { /* dossier absent */ } return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 8) }
const CODE = ['orca', 'Projects', 'projects', 'Projets', 'projets', 'Developer', 'Development', 'dev', 'code', 'Code', 'src', 'Sites', 'www', 'workspace', 'workspaces', 'repos', 'GitHub', 'github', 'git', 'CascadeProjects', 'conductor'], SKIP = /^(\.|node_modules$|Library$|dist$|build$|vendor$|target$|venv$|__pycache__$|Pods$)/, GUARD = ['Documents', 'Desktop', 'Downloads', 'Library', 'Pictures', 'Movies', 'Music']
/** Dossiers où chercher du code : ceux de tes projets connus et les noms habituels. Documents, Bureau et Téléchargements restent fermés. */
export function places(known, home) { const l = [...known.map(p => dirname(p)), ...CODE.map(x => join(home, x))].filter(d => d.startsWith(home + sep) && !GUARD.includes(d.slice(home.length + 1).split(sep)[0]) && !d.slice(home.length + 1).startsWith('.') && existsSync(d)).map(d => { try { return realpathSync(d) } catch { return '' } }).filter(Boolean), u = [...new Set(l)]; return u.filter(d => !u.some(x => x !== d && d.startsWith(x + sep))) }
/** Projets posés directement dans le dossier personnel. Les dossiers protégés et synchronisés ne sont pas ouverts. */
export function loose(home) { try { return readdirSync(home, { withFileTypes: true }).filter(e => e.isDirectory() && !SKIP.test(e.name) && !GUARD.includes(e.name) && !/^(OneDrive|Dropbox|Google Drive|iCloud|Applications|Public|go|YAK mis)/i.test(e.name)).map(e => join(home, e.name)).filter(d => existsSync(join(d, '.git')) || marks(d)) } catch { return [] } }
/** Tous les dossiers de code sous ces emplacements. Un projet trouvé n'est pas fouillé plus loin. */
export function repos(roots, max = 300, deep = 5) { const out = new Set(), todo = roots.map(d => [d, 0]); let seen = 0; while (todo.length && out.size < max && seen < 8000) { const [d, n] = todo.shift(); seen++; if (n && existsSync(join(d, '.git')) || n && marks(d)) { out.add(d); continue } if (n >= deep) continue; try { for (const e of readdirSync(d, { withFileTypes: true })) if (e.isDirectory() && !SKIP.test(e.name)) todo.push([join(d, e.name), n + 1]) } catch { /* accès refusé */ } } return [...out] }
const git = (cwd, ...a) => new Promise(r => execFile('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', ...a], { cwd, timeout: 8000, windowsHide: true, maxBuffer: 4e6, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (e, o) => r(e ? null : o.trim())))
const SEP = '\x1f', iso = ms => ms ? new Date(ms).toISOString() : undefined
/** Nom de fichier tel que Git l'écrit, avec ses accents codés en octal */
const plain = f => { f = f.split(' -> ').at(-1); if (!f.startsWith('"')) return f; const b = []; const t = f.slice(1, -1); for (let i = 0; i < t.length; i++) { if (t[i] !== '\\') { b.push(...Buffer.from(t[i])); continue } const o = t.slice(i + 1, i + 4); if (/^[0-7]{3}$/.test(o)) { b.push(parseInt(o, 8)); i += 3 } else { b.push(...Buffer.from({ n: '\n', t: '\t' }[t[i + 1]] ?? t[i + 1] ?? '')); i++ } } return Buffer.from(b).toString('utf8') }
/** État d'un dépôt : où il en est, ce qui vient d'y changer, et son retard sur la version principale déjà reçue */
export async function gitOf(dir) {
  if (!existsSync(join(dir, '.git'))) return null
  const [st, log, origin, common] = await Promise.all([git(dir, 'status', '--porcelain=v1', '--branch'), git(dir, 'log', '-4', '--format=%H%x1f%cI%x1f%s'), git(dir, 'remote', 'get-url', 'origin'), git(dir, 'rev-parse', '--path-format=absolute', '--git-common-dir')]); if (st === null) return null
  const [head, ...l] = st.split('\n'), commits = (log ?? '').split('\n').filter(Boolean).map(x => { const [sha, at, msg] = x.split(SEP); return { sha, at, msg: (msg ?? '').slice(0, 140) } }), files = l.slice(0, 400).flatMap(x => { const f = plain(x.slice(3)); try { return [{ f, at: iso(statSync(join(dir, f)).mtimeMs) }] } catch { return [] } }).sort((a, b) => b.at.localeCompare(a.at))
  const main = await git(dir, 'rev-parse', '--abbrev-ref', 'origin/HEAD').then(async x => x && x !== 'origin/HEAD' ? x : await git(dir, 'rev-parse', '--verify', '-q', 'origin/main') ? 'origin/main' : await git(dir, 'rev-parse', '--verify', '-q', 'origin/master') ? 'origin/master' : null), gap = main && (await git(dir, 'rev-list', '--left-right', '--count', `HEAD...${main}`))?.split(/\s+/).map(Number)
  let heard; try { heard = iso(statSync(join(common ?? join(dir, '.git'), 'FETCH_HEAD')).mtimeMs) } catch { /* jamais reçu */ }
  return { branch: head.slice(3).split('...')[0].replace(/^No commits yet on /, '').replace(/^HEAD \(no branch\)$/, 'aucune'), dirty: l.length, ahead: +(head.match(/ahead (\d+)/)?.[1] ?? 0), behind: +(head.match(/behind (\d+)/)?.[1] ?? 0), sha: commits[0]?.sha, last: commits[0]?.at, msg: commits[0]?.msg, commits: commits.slice(0, 4), edit: files[0]?.at, files: files.slice(0, 5), main: main?.slice(7), off: gap ? { more: gap[0], less: gap[1] } : undefined, heard, store: common ?? undefined, repo: origin?.match(/github\.com[/:]([\w-]+\/[\w.-]+?)(?:\.git)?$/i)?.[1] ?? null }
}
/** Dernier fichier touché dans un dossier sans Git, sans ouvrir les dépendances */
export function newest(dir, max = 1500) { const todo = [dir]; let best, n = 0; while (todo.length && n < max) { const d = todo.shift(); try { for (const e of readdirSync(d, { withFileTypes: true })) { if (n++ > max) break; if (e.isDirectory()) { if (!SKIP.test(e.name)) todo.push(join(d, e.name)); continue } if (!e.isFile() || e.name.startsWith('.') || /\.log$/i.test(e.name)) continue; const at = statSync(join(d, e.name)).mtimeMs; if (!best || at > best.at) best = { f: join(d, e.name).slice(dir.length + 1), at } } } catch { /* accès refusé */ } } return best && { f: best.f, at: iso(best.at) } }
const fact = d => { let version, pkg, born; try { const j = JSON.parse(readFileSync(join(d, 'package.json'), 'utf8')); version = typeof j.version === 'string' ? j.version.slice(0, 30) : undefined; pkg = typeof j.name === 'string' ? j.name.slice(0, 80) : undefined } catch { /* pas de package.json */ } try { born = iso(statSync(d).birthtimeMs) } catch { /* inconnu */ } return { version, pkg, born } }
const ICON = /^(logo|icon|icone|app-?icon|apple-touch-icon|favicon|android-chrome-\d+x\d+|icon-?\d+(x\d+)?|icone-?\d+x\d+)\.(svg|png|webp|jpe?g|ico)$/i, ICONDIR = ['public', 'public/icons', 'public/images', 'public/img', 'public/assets', 'app', 'src/app', 'assets', 'assets/images', 'assets/icons', 'src/assets', 'src/assets/images', 'static', 'src-tauri/icons', 'build', 'resources', 'images', 'img', 'frontend/public', 'web/public', 'client/public', 'docs', '']
/** Le logo du projet : celui que l'application déclare, sinon le mieux nommé et le plus net de ses dossiers d'images */
export function logoIn(dir, inner = true) {
  const at = f => { try { const s = statSync(join(dir, f)); return s.isFile() && s.size > 60 && s.size < 8e6 ? { f, at: s.mtimeMs, size: s.size } : null } catch { return null } }, read = f => { try { return JSON.parse(readFileSync(join(dir, f), 'utf8')) } catch { return null } }
  const e = read('app.json')?.expo, said = [e?.icon, e?.ios?.icon, e?.android?.adaptiveIcon?.foregroundImage].filter(x => typeof x === 'string' && !x.split('/').includes('..')).map(x => at(x)).find(Boolean); if (said) return said
  for (const d of ['public', 'app', 'src/app', 'static', '', 'frontend/public', 'web/public']) for (const f of ['manifest.webmanifest', 'manifest.json', 'site.webmanifest']) { const m = read(join(d, f)), l = (Array.isArray(m?.icons) ? m.icons : []).filter(x => typeof x?.src === 'string' && !/^https?:|^data:|\.\./.test(x.src)).sort((a, b) => parseInt(b.sizes) - parseInt(a.sizes)); for (const x of l) { const k = at(join(d, x.src.replace(/^\.?\//, '').split('?')[0])); if (k) return k } }
  const rank = n => (/^(app-?icon|apple-touch|icon|icone)/i.test(n) ? 0 : /^(android-chrome|logo)/i.test(n) ? 1 : 2) + (/\.ico$/i.test(n) ? 3 : 0), l = []; for (const [i, d] of ICONDIR.entries()) try { for (const n of readdirSync(join(dir, d)).slice(0, 500)) if (ICON.test(n)) { const k = at(join(d, n)); if (k) l.push({ ...k, r: rank(n) * 100 + i - Math.min(20, k.size / 5000) }) } } catch { /* dossier absent */ } const b = l.sort((a, b) => a.r - b.r)[0]; if (b) return { f: b.f, at: b.at, size: b.size }; if (!inner) return null
  // Rien en haut : l'interface est parfois rangée plus bas, dans un sous-projet
  const todo = [['', 0]]; let n = 0; while (todo.length && n++ < 200) { const [d, k] = todo.shift(); if (d && existsSync(join(dir, d, 'package.json'))) { const x = logoIn(join(dir, d), false); if (x) return { ...x, f: `${d}/${x.f.replace(/^\.\//, '')}` } } if (k < 3) try { for (const e of readdirSync(join(dir, d), { withFileTypes: true })) if (e.isDirectory() && !SKIP.test(e.name)) todo.push([d ? `${d}/${e.name}` : e.name, k + 1]) } catch { /* accès refusé */ } } return null
}
const study = async d => { const g = await gitOf(d); return { path: d, name: basename(d), git: g, ...fact(d), ...(!g && { touch: newest(d) }), ...(isExpo(d) && { expo: true }), logo: logoIn(d) ?? undefined } }
/** Ce que GitHub a vraiment, sans rien télécharger ni changer. Aucune fenêtre de mot de passe ne s'ouvre. */
export async function remote(dir) {
  const g = await gitOf(dir); if (!g?.sha) throw new Error('Ce dossier n’a pas d’historique Git'); const t = await new Promise((ok, no) => execFile('git', ['ls-remote', '--symref', 'origin', 'HEAD', `refs/heads/${g.branch}`], { cwd: dir, timeout: 20_000, windowsHide: true, env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GIT_ASKPASS: '', SSH_ASKPASS: '', GCM_INTERACTIVE: 'never', GIT_SSH_COMMAND: 'ssh -oBatchMode=yes -oConnectTimeout=10' } }, (e, o) => e ? no(new Error(/auth|denied|not found|could not read/i.test(e.message) ? 'GitHub refuse la lecture de ce dépôt depuis ce dossier' : 'GitHub ne répond pas pour ce dossier')) : ok(String(o))))
  const main = t.match(/^ref: refs\/heads\/(\S+)\s+HEAD/m)?.[1], top = t.match(/^([0-9a-f]{40,64})\s+HEAD$/m)?.[1], mine = t.match(/^([0-9a-f]{40,64})\s+refs\/heads\//m)?.[1], has = async s => s ? await git(dir, 'cat-file', '-e', s + '^{commit}') !== null : false, in1 = async s => s ? await git(dir, 'merge-base', '--is-ancestor', s, 'HEAD') !== null : false, know = await has(top)
  return { at: new Date().toISOString(), main, head: top?.slice(0, 7), /** la version principale de GitHub est comprise dans ce dossier */ whole: know && await in1(top), /** des commits de GitHub n'ont jamais été reçus ici */ unseen: !!top && !know, less: know ? +(await git(dir, 'rev-list', '--count', `HEAD..${top}`) ?? 0) : undefined, more: know ? +(await git(dir, 'rev-list', '--count', `${top}..HEAD`) ?? 0) : undefined, branch: mine ? await in1(mine) ? 'ok' : 'retard' : 'absente' }
}
const APPS = [['Cursor'], ['Visual Studio Code'], ['Windsurf'], ['Zed'], ['WebStorm'], ['Orca'], ['Conductor'], ['Xcode'], ['Terminal', '/System/Applications/Utilities/Terminal.app'], ['iTerm']]
export const apps = home => process.platform !== 'darwin' ? [] : ['Finder', ...APPS.filter(([n, f]) => [f, `/Applications/${n}.app`, join(home, 'Applications', `${n}.app`)].some(x => x && existsSync(x))).map(([n]) => n)]
async function pool(l, n, f) { const out = []; let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < l.length) { const k = i++; out[k] = await f(l[k]) } })); return out }
/** Ce que répond un port de cet ordinateur : titre de la page et temps de réponse */
export async function knock(port, get = fetch) { const t = Date.now(); try { const r = await get(`http://127.0.0.1:${port}/`, { redirect: 'manual', signal: AbortSignal.timeout(2500), headers: { accept: 'text/html,*/*' } }); let title; if (/html/.test(r.headers.get('content-type') ?? '')) { let s = ''; const d = new TextDecoder(); for await (const b of r.body) { s += d.decode(b, { stream: true }); if (s.length > 60_000 || /<\/title>/i.test(s)) break } title = s.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1].replace(/\s+/g, ' ').trim().slice(0, 90) } else await r.body?.cancel(); return { http: r.status, ms: Date.now() - t, title } } catch { return {} } }
const since = (e, now) => { const m = e.match(/^(?:(\d+)-)?(?:(\d+):)?(\d+):(\d+)$/); return m ? new Date(now - ((+(m[1] ?? 0) * 24 + +(m[2] ?? 0)) * 3600 + +m[3] * 60 + +m[4]) * 1000).toISOString() : undefined }
export const psLines = (t, now = Date.now()) => new Map((t ?? '').split('\n').flatMap(l => { const m = l.match(/^\s*(\d+)\s+(\d+)\s+(\S+)\s+([\d.]+)\s+(\d+)\s+(\S+)\s+(.*)$/); return m ? [[+m[1], { ppid: +m[2], since: since(m[3], now), cpu: +m[4], mem: Math.round(+m[5] / 1024), tty: !/^\?+$/.test(m[6]), cmd: m[7] }]] : [] }))

const AGE = 60_000
export function radar({ home = homedir(), runs = () => [], self = process.pid, run = cmd, get = fetch } = {}) {
  home = realpathSync(home); let code = { at: 0, key: '', l: [] }, files = new Map(), boxes = new Set(), dirs = new Set(), acting = false, busy
  async function scan(known = [], fresh = false) {
    const now = Date.now(), uid = process.getuid?.(), who = uid === undefined ? [] : ['-a', '-u', String(uid)]
    const [ps, cwd, net, outs, dock] = await Promise.all([run('ps', ['-Ao', 'pid=,ppid=,etime=,pcpu=,rss=,tty=,command=']), run('lsof', ['-nP', ...who, '-d', 'cwd', '-Fpfn']), run('lsof', ['-nP', ...who, '-iTCP', '-sTCP:LISTEN', '-Fpcfn']), run('lsof', ['-nP', ...who, '-d', '1,2', '-Fpftn']), run('docker', ['ps', '--format', '{{json .}}'], 4000)])
    const P = psLines(ps, now), C = new Map(fields(cwd).filter(x => x.n).map(x => [x.pid, x.n])), N = new Map(), O = new Map(), ours = runs()
    for (const x of fields(net)) { const port = +(x.n?.match(/:(\d+)$/)?.[1] ?? 0); if (port) N.set(x.pid, [...new Set([...N.get(x.pid) ?? [], port])]) }
    for (const x of fields(outs)) if (x.t === 'REG' && x.n && !/\/(dev|proc)\//.test(x.n)) O.set(x.pid, x.n)
    const live = new Map(), other = []
    for (const [pid, p] of P) {
      const d = C.get(pid), ports = N.get(pid) ?? [], r = d && rootOf(d, home), name = p.cmd.split(' ')[0]
      if (!r) { if (ports.length && pid !== self) other.push({ name: basename(name).slice(0, 40), ports: ports.sort((a, b) => a - b), kind: kindOf(p.cmd), known: /\/(System|usr\/libexec|Applications)\//.test(name) || name.startsWith('/Library') }); continue }
      // Les outils de lecture, ceux de YAK compris, ne sont pas des projets en marche
      if (/^\(|(^|\/)(git(-[\w-]+)?|ps|lsof|docker)$/.test(name)) continue
      if (SHELL.test(name) && !/\.(sh|command)\b/.test(p.cmd) || pid !== self && P.get(p.ppid)?.cmd && p.ppid === self && /^(ps|lsof|git|docker) /.test(p.cmd)) continue
      live.set(r, [...live.get(r) ?? [], { pid, ppid: p.ppid, cmd: hide(p.cmd.replaceAll(home, '~')).slice(0, 220), kind: kindOf(p.cmd), since: p.since, cpu: p.cpu, mem: p.mem, ports: ports.sort((a, b) => a - b), tty: p.tty, out: O.get(pid), yak: pid === self }])
    }
    const docker = (dock ?? '').split('\n').flatMap(l => { try { const j = JSON.parse(l); return [{ id: String(j.ID), name: String(j.Names), image: String(j.Image), state: String(j.Status), ports: [...new Set([...String(j.Ports).matchAll(/:(\d+)->/g)].map(m => +m[1]))], dir: String(j.Labels ?? '').match(/com\.docker\.compose\.project\.working_dir=([^,]+)/)?.[1] }] } catch { return [] } })
    const key = known.join('|'), stale = fresh || code.key !== key || now - code.at > AGE; if (stale) { const l = [...repos(places([...known, ...live.keys()], home)), ...loose(home)], inside = [...new Set([...known.filter(existsSync).map(p => realpathSync(p)), ...live.keys(), ...l])]; code = { at: now, key, l: await pool(inside, 8, study) } }
    for (const d of live.keys()) if (!code.l.some(x => x.path === d)) code.l.push(await study(d))
    const ports = [...new Set([...[...live.values()].flat().flatMap(x => x.ports), ...docker.flatMap(x => x.ports)])].slice(0, 60), doors = new Map(await Promise.all(ports.map(async p => [p, { port: p, ...await knock(p, get) }])))
    files = new Map(); boxes = new Set(docker.map(x => x.id))
    const list = code.l.map(({ path, name, git, ...more }) => {
      const procs = live.get(path) ?? [], own = ours.find(r => r.path === path), box = docker.filter(x => x.dir && (x.dir === path || x.dir.startsWith(path + sep))), logs = [...own?.log.length ? [{ id: 'yak:' + path, name: 'Lancé par YAK', at: new Date(now).toISOString() }] : []]
      const on = own?.on || procs.length > 0 || box.length > 0; for (const f of [...new Set([...procs.flatMap(x => x.out ?? []), ...(on || git?.edit || git?.last ? logsIn(path).map(x => x.file) : [])])]) try { const s = statSync(f); logs.push({ id: f, name: f.startsWith(path + sep) ? f.slice(path.length + 1) : f.replace(home, '~'), at: s.mtime.toISOString(), size: s.size }) } catch { /* effacé entre-temps */ }
      for (const b of box) logs.push({ id: 'docker:' + b.id, name: 'Docker, ' + b.name, at: new Date(now).toISOString() })
      let errs = 0; if (on) for (const g of logs.slice(0, 4)) try { const l = g.id.startsWith('yak:') ? own.log : g.id.startsWith('docker:') || now - Date.parse(g.at) > 864e5 ? [] : tail(g.id, 200, 48_000).lines; g.errs = l.filter(faulty).length; errs += g.errs } catch { /* illisible */ }
      for (const g of logs) files.set(g.id, path)
      const seen = [git?.edit, git?.last, more.touch?.at, ...procs.map(x => x.since)].filter(Boolean).sort().at(-1); return { path, name, git, ...more, on, procs: procs.map(({ out, ...x }) => x), docker: box.map(({ dir, ...x }) => x), ports: [...new Set([...procs.flatMap(x => x.ports), ...box.flatMap(x => x.ports)])].map(p => doors.get(p) ?? { port: p }), logs, errs, seen, terminal: procs.some(x => x.tty) && !own?.on }
    }).sort((a, b) => +b.on - +a.on || (b.seen ?? '').localeCompare(a.seen ?? ''))
    for (const b of docker) files.set('docker:' + b.id, b.dir ?? ''); dirs = new Set(list.map(x => x.path)); return { apps: apps(home), at: new Date(now).toISOString(), full: !!(ps && cwd), folders: places([...known, ...live.keys()], home).map(d => d.replace(home, '~')), list, other: other.sort((a, b) => a.ports[0] - b.ports[0]), docker: docker.filter(b => !b.dir || !list.some(x => x.docker.some(y => y.id === b.id))) }
  }
  return {
    /** Une seule lecture à la fois : deux pages ouvertes partagent la même */
    scan(known, fresh) { const l = (Array.isArray(known) ? known : []).filter(x => typeof x === 'string').slice(0, 100); if (fresh && busy) return busy.catch(() => {}).then(() => this.scan(known, true)); return busy ??= scan(l, fresh).finally(() => { busy = undefined }) },
    /** Compare un dossier déjà vu avec GitHub */
    async version(path) { if (!dirs.has(path)) throw new Error('Ce dossier n’est plus suivi. Actualise la page.'); return remote(path) },
    /** Ouvre un dossier déjà vu dans une application de la liste */
    async open(path, app) { if (!dirs.has(path)) throw new Error('Ce dossier n’est plus suivi. Actualise la page.'); if (!apps(home).includes(app)) throw new Error('Cette application n’est pas sur cet ordinateur'); if (await run('open', ['-a', app, path]) === null) throw new Error('L’application ne s’est pas ouverte'); return { ok: true } },
    /** Entretien d'un dossier déjà vu : ménage, branches, version principale */
    async care(what, d) {
      const path = String(d.path ?? ''); if (what === 'remettre') { const r = D.restore(d.id, home); code.at = 0; return r } if (what === 'logo') { if (!path.startsWith(home + sep) || !existsSync(path) || !marks(path) && !existsSync(join(path, '.git'))) throw new Error('Ce dossier n’est pas un projet'); const l = logoIn(path); if (!l) throw new Error('Aucun logo dans ce dossier'); if (d.had === `local:${l.f}:${l.at}`) return { same: true }; const x = l.f.split('.').at(-1).toLowerCase(); return { ...l, type: { svg: 'image/svg+xml', jpg: 'image/jpeg', ico: 'image/x-icon' }[x] ?? 'image/' + x, data: readFileSync(realpathSync(join(path, l.f))).toString('base64') } }
      if (!dirs.has(path)) throw new Error('Ce dossier n’est plus suivi. Actualise la page.')
      if (what === 'appli') { const s = sheet(path), [o, l] = await Promise.all([d.net === false ? undefined : outside(s, get), liveApp([...new Set([...(Array.isArray(d.ports) ? d.ports : []).filter(Number.isInteger), 8081, 8082, 19000])].slice(0, 8), s, get)]); return { at: new Date().toISOString(), ...s, ...o, live: l } }
      if (what === 'menage') return D.tidy(path); if (what === 'branches') return D.branches(path); if (what === 'etat') return D.ready(path, d.fetch === true)
      // Un seul changement à la fois
      const go = { ranger: () => D.aside(path, (Array.isArray(d.files) ? d.files : []).filter(x => typeof x === 'string').slice(0, 400), home), enregistrer: () => D.save(path, d.msg), recevoir: () => D.receive(path), publier: () => D.publish(path, d.head) }[what]; if (!go) throw new Error('Action inconnue'); if (acting) throw new Error('Une autre action est en cours'); acting = true; try { return await go() } finally { acting = false; code.at = 0 }
    },
    /** Lit seulement un journal que le dernier passage a trouvé, jamais un fichier demandé au hasard */
    async log(id) {
      if (!files.has(id)) throw new Error('Ce journal n’est plus suivi. Actualise la page.'); if (id.startsWith('yak:')) { const r = runs().find(x => x.path === id.slice(4)); return { at: new Date().toISOString(), lines: (r?.log ?? []).map(hide) } }
      if (id.startsWith('docker:') && boxes.has(id.slice(7))) { const t = await new Promise(ok => execFile('docker', ['logs', '--tail', '200', id.slice(7)], { timeout: 8000, maxBuffer: 5e6 }, (_, a, b) => ok(`${a ?? ''}\n${b ?? ''}`))); return { at: new Date().toISOString(), lines: t.replace(ANSI, '').split(/\r?\n/).filter(x => x.trim()).slice(-200).map(x => hide(x.slice(0, 600))) } }
      return tail(id)
    },
  }
}
