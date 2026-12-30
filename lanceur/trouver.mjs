/* Retrouve les accès déjà présents sur cet ordinateur : comptes des outils, fichiers .env de tes projets, IA locales, fichier Google téléchargé.
   Rien ne part d'ici sans un clic : la page reçoit d'abord des noms, puis demande chaque accès un par un. Rien n'est écrit sur le disque.
   Les navigateurs et leurs mots de passe ne sont jamais ouverts. */
import { execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { isAbsolute, join } from 'node:path'

const HELD = new Map(), MIN = 60_000, clean = () => { for (const [k, v] of HELD) if (Date.now() - v.at > 10 * MIN) HELD.delete(k) }
const read = f => { try { const s = statSync(f); return s.isFile() && s.size < 300_000 ? readFileSync(f, 'utf8') : '' } catch { return '' } }
const role = k => { try { return JSON.parse(Buffer.from(k.split('.')[1], 'base64url').toString()).role } catch { return '' } }
/** Ce qu'une valeur est, à sa forme. « non » : accès trop puissant, YAK ne le prend pas. */
export function kindOf(v) {
  if (/^sk_live_|^sk_test_/.test(v)) return { no: 'Stripe à accès complet' }; if (/^sb_secret_/.test(v) || /^eyJ/.test(v) && role(v) === 'service_role') return { no: 'Supabase à accès complet' }
  if (/^rk_live_\w{16,}$/.test(v)) return { to: 'stripe', name: 'Stripe' }; if (/^(github_pat_\w{20,}|gh[pous]_\w{20,})$/.test(v)) return { to: 'github', name: 'GitHub' }; if (/^sk-ant-[\w-]{20,}$/.test(v)) return { to: 'claude', name: 'Claude' }
  if (/^sk-or-[\w-]{20,}$/.test(v)) return { to: 'ia', name: 'OpenRouter' }; if (/^gsk_\w{20,}$/.test(v)) return { to: 'ia', name: 'Groq' }; if (/^sk-(proj|svcacct)-[\w-]{20,}$/.test(v)) return { to: 'ia', name: 'OpenAI' }; if (/^sk-[0-9a-f]{32}$/.test(v)) return { to: 'ia', name: 'DeepSeek' }; if (/^nf[a-z]_\w{20,}$/.test(v)) return { to: 'netlify', name: 'Netlify' }
  if (/^sb_publishable_[\w-]{10,}$/.test(v) || /^eyJ/.test(v) && role(v) === 'anon') return { part: 'key' }; if (/^https:\/\/[a-z0-9]{20}\.supabase\.co\/?$/.test(v)) return { part: 'url' }; return null
}
export const envLines = t => t.split(/\r?\n/).flatMap(l => { const m = l.match(/^\s*(?:export\s+)?([A-Z][A-Z0-9_]*)\s*=\s*(.*?)\s*$/i); return m ? [[m[1], m[2].replace(/\s+#.*$/, '').replace(/^(["'`])(.*)\1$/, '$2')]] : [] })
/** Accès d'un projet, lus dans ses fichiers .env */
export function inEnv(texts) {
  const out = [], no = new Set(); let url, key; for (const t of texts) for (const [, v] of envLines(t)) { const k = kindOf(v); if (!k) continue; if (k.no) no.add(k.no); else if (k.part === 'url') url ??= v.replace(/\/$/, ''); else if (k.part === 'key') key = key && /^sb_/.test(key) ? key : v; else if (!out.some(x => x.value === v)) out.push({ ...k, value: v }) }
  if (url && key) out.push({ to: 'supabase', name: 'Supabase', value: JSON.stringify({ url, key }) }); return { out, no: [...no] }
}
/** Clés de lecture de l'outil Stripe, une par compte, avec leur fin */
export const inStripe = t => t.split(/^\s*\[/m).slice(1).flatMap(b => { const v = k => b.match(new RegExp(`^\\s*${k}\\s*=\\s*["']([^"']+)["']`, 'm'))?.[1], key = v('live_mode_api_key'); return key && /^rk_live_\w{16,}$/.test(key) ? [{ to: 'stripe', name: 'Stripe', value: key, who: v('display_name') ?? b.slice(0, b.indexOf(']')).replace(/["']/g, ''), expires: v('live_mode_key_expires_at')?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] }] : [] })
const cmd = (f, a, env) => new Promise(ok => { try { execFile(f, a, { timeout: 8000, windowsHide: true, maxBuffer: 1e5, env: { ...process.env, ...env } }, (e, o) => ok(e ? '' : String(o).trim())) } catch { ok('') } })
/** Compte GitHub déjà ouvert, sans jamais afficher de fenêtre */
const gitQuiet = () => new Promise(ok => { let o = ''; try { const p = spawn('git', ['credential', 'fill'], { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'], env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never', GIT_ASKPASS: '', SSH_ASKPASS: '' } }), t = setTimeout(() => p.kill(), 8000); p.on('error', () => { clearTimeout(t); ok('') }); p.stdout.on('data', b => { if (o.length < 1e4) o += b }); p.on('close', () => { clearTimeout(t); ok(o.match(/^password=(\S+)\r?$/m)?.[1] ?? '') }); p.stdin.on('error', () => {}); p.stdin.end('protocol=https\nhost=github.com\n\n') } catch { ok('') } })
const ping = async (url, get) => { try { const r = await get(url, { signal: AbortSignal.timeout(1500), redirect: 'error' }); return r.ok ? await r.json() : null } catch { return null } }
const google = home => { const d = join(home, 'Downloads'), l = (() => { try { return readdirSync(d) } catch { return [] } })().filter(f => /^client_secret.*\.json$/i.test(f)).map(f => { try { return { f, at: statSync(join(d, f)).mtimeMs } } catch { return null } }).filter(Boolean).sort((a, b) => b.at - a.at); for (const x of l) { const t = read(join(d, x.f)); try { const j = JSON.parse(t); if (j.installed?.client_id) return [{ to: 'google', name: 'Google', value: t, where: 'Téléchargements', at: x.at }] } catch { /* autre fichier */ } } return [] }

export function finder({ home = homedir(), get = fetch, run = cmd, git = gitQuiet, env = process.env, win = process.platform === 'win32' } = {}) {
  return {
    async find({ projects = [], only } = {}) {
      clean(); const got = [], no = []; if (only === 'google') got.push(...google(home))
      else {
        const roam = env.APPDATA ?? join(home, 'AppData', 'Roaming'), stripe = inStripe(read(join(env.XDG_CONFIG_HOME ?? join(home, '.config'), 'stripe', 'config.toml'))).map(x => ({ ...x, where: 'Outil Stripe' })), net = [join(roam, 'netlify', 'Config', 'config.json'), join(home, '.config', 'netlify', 'config.json'), join(home, 'Library', 'Preferences', 'netlify', 'config.json')].flatMap(f => { try { return Object.values(JSON.parse(read(f)).users ?? {}).flatMap(u => u?.auth?.token ? [{ to: 'netlify', name: 'Netlify', value: String(u.auth.token), who: u.email, where: 'Outil Netlify' }] : []) } catch { return [] } })
        const [gh, gc, ollama, lm] = await Promise.all([run('gh', ['auth', 'token']), git(), ping('http://127.0.0.1:11434/api/tags', get), ping('http://127.0.0.1:1234/v1/models', get)]), hub = [gh, gc].find(k => /^(github_pat_\w{20,}|gh[a-z]_\w{20,})$/.test(k)); if (hub) got.push({ to: 'github', name: 'GitHub', value: hub, where: hub === gh ? 'Outil GitHub' : 'Compte de Git' })
        got.push(...stripe, ...net.slice(0, 1), ...google(home)); if (ollama) got.push({ to: 'local', name: 'Ollama', value: 'http://localhost:11434', who: `${ollama.models?.length ?? 0} modèle${(ollama.models?.length ?? 0) > 1 ? 's' : ''}`, where: 'IA de cet ordinateur' }); if (lm) got.push({ to: 'local', name: 'LM Studio', value: 'http://localhost:1234/v1', who: `${lm.data?.length ?? 0} modèle${(lm.data?.length ?? 0) > 1 ? 's' : ''}`, where: 'IA de cet ordinateur' })
        for (const p of (Array.isArray(projects) ? projects : []).slice(0, 40)) { if (typeof p?.path !== 'string' || !isAbsolute(p.path) || /[\0\r\n"]/.test(p.path) || (win ? !/^[A-Za-z]:[\\/](?![\\/])/.test(p.path) : p.path.startsWith('//')) || !existsSync(p.path)) continue; let dir; try { dir = realpathSync(p.path) } catch { continue } const r = inEnv(['.env.local', '.env', '.env.production', '.env.production.local'].map(f => read(join(dir, f)))); no.push(...r.no.map(n => ({ name: n, project: p.id }))); got.push(...r.out.map(x => ({ ...x, project: p.id, where: 'Fichier .env du projet' }))) }
      }
      const seen = new Set(); return { list: got.filter(x => { const k = x.to + x.value + (x.to === 'supabase' || x.to === 'stripe' ? x.project ?? '' : ''); return !seen.has(k) && !!seen.add(k) }).map(({ value, ...x }) => { const id = randomBytes(12).toString('hex'); HELD.set(id, { at: Date.now(), value }); return { id, ...x } }), no }
    },
    /** Une seule remise par accès */
    take({ id }) { clean(); const x = HELD.get(id); if (!x) throw new Error('Cette recherche a expiré. Relance-la.'); HELD.delete(id); return { value: x.value } },
  }
}
