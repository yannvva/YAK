/* Qui accède à quelle base, d'après le code source : tables lues, ajoutées, modifiées ou supprimées, et qui a changé ce code.
   Lecture seule. Aucune clé ne sort d'ici : seulement des noms de bases, de tables, de fichiers et de personnes. */
import { execFile } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, dirname, join, sep } from 'node:path'

const SKIP = /^(node_modules|\..*|Pods|DerivedData|dist|build|out|vendor|target|venv|env|site-packages|__pycache__|backups?|_archives?|poste|coverage|test-results|dist-demo|public_html_old)$/, CODE = /\.([cm]?[jt]sx?|py|php|vue|svelte)$/, TEST = /\.(test|spec|stories)\.|(^|\/)(tests?|__tests__|__mocks__|fixtures|e2e)\/|(^|\/)test_[^/]+\.py$|\.d\.ts$|\.min\.js$/
const git = (cwd, a, ms = 20_000) => new Promise(r => execFile('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'core.quotepath=false', ...a], { cwd, timeout: ms, windowsHide: true, maxBuffer: 2e7, env: { ...process.env, GIT_TERMINAL_PROMPT: '0' } }, (e, o) => r(e ? null : o)))
/** Enlève les commentaires en gardant les positions */
export function bare(t, py) {
  let o = '', i = 0, q = ''; const blank = s => s.replace(/[^\n]/g, ' ')
  while (i < t.length) { const c = t[i], d = t[i + 1]
    if (q) { if (c === '\\') { o += c + (d ?? ''); i += 2; continue } if (q.length === 3 ? t.startsWith(q, i) : c === q || c === '\n' && q !== '`') { o += t.slice(i, i + q.length); i += q.length; q = ''; continue } o += c; i++; continue }
    if (py && (t.startsWith('"""', i) || t.startsWith("'''", i))) { q = t.slice(i, i + 3); o += q; i += 3; continue }
    if (py && c === '#' || !py && c === '/' && d === '/' && t[i - 1] !== ':') { const e = t.indexOf('\n', i), s = t.slice(i, e < 0 ? t.length : e); o += blank(s); i += s.length; continue }
    if (!py && c === '/' && d === '*') { const e = t.indexOf('*/', i + 2), s = t.slice(i, e < 0 ? t.length : e + 2); o += blank(s); i += s.length; continue }
    // Une apostrophe dans un texte affiché n'ouvre pas une chaîne
    if (c === '"' || c === '`' || c === "'" && !/[\p{L}\d]/u.test(t[i - 1] ?? '')) q = c; o += c; i++ }
  return o
}
/** Arguments d'un appel, i étant la position après la parenthèse ouvrante */
function args(t, i) { const out = []; let n = 0, q = '', from = i; for (let k = i; k < t.length && k < i + 6000; k++) { const c = t[k]; if (q) { if (c === '\\') k++; else if (c === q) q = ''; continue } if (c === '"' || c === "'" || c === '`') q = c; else if ('([{'.includes(c)) n++; else if (')]}'.includes(c)) { if (!n--) { const a = t.slice(from, k).trim(); if (a) out.push(a); return { a: out, end: k + 1 } } } else if (c === ',' && !n) { out.push(t.slice(from, k).trim()); from = k + 1 } } return { a: out, end: i } }
const WRITE = { setDoc: 'm', updateDoc: 'm', addDoc: 'a', deleteDoc: 's', set: 'm', update: 'm', add: 'a', create: 'a', delete: 's', insert: 'a', upsert: 'm' }, READ = /^(get|getDocs?|getDocs?From(Server|Cache)|onSnapshot|on_snapshot|stream|where|select|orderBy|order_by|limit|count|query|getCountFromServer|getAggregateFromServer|aggregate|listDocuments|list_documents|find\w*|startAfter|start_after)$/
const DB = /^(?:\w*(?:db|firestore|fs)\w*|getFirestore\(.*\)|(?:self|this|app|ctx)\.\w*(?:db|firestore)\w*)$/i

/** Accès à la base dans un fichier : table, opération, ligne. « * » quand le nom est choisi à l'exécution. */
export function accessIn(src, { py = false, consts = new Map(), fire = true, supa = false, sql = false, prisma = false } = {}) {
  const t = bare(src, py), out = [], own = new Map(), starts = [0]; for (let i = t.indexOf('\n'); i >= 0; i = t.indexOf('\n', i + 1)) starts.push(i + 1)
  const line = p => { let a = 0, b = starts.length - 1; while (a < b) { const m = (a + b + 1) >> 1; if (starts[m] <= p) a = m; else b = m - 1 } return a + 1 }, put = (tb, op, p) => { if (tb) out.push({ t: tb, op, l: line(p) }) }
  // Une variable qui prend plusieurs valeurs, ou un paramètre, ne nomme pas une table à coup sûr
  for (const m of t.matchAll(/(?:^|\n|;|\{)[ \t]*(?:export[ \t]+)?(?:const[ \t]+|let[ \t]+|var[ \t]+)?([A-Za-z_]\w*)[ \t]*(?::[ \t]*(?:str|string)[ \t]*)?=[ \t]*([^\n;]*)/g)) { const v = m[2].match(/^(['"`])([\w-]{2,60})\1\s*(?:as\b.*)?$/)?.[2] ?? null; own.set(m[1], own.has(m[1]) && own.get(m[1]) !== v ? null : v) }
  /** Nom de table écrit dans une expression ; un chemin « users/id/favoris » donne « users/favoris » */
  const lit = e => { const q = e.match(/^f?(['"`])([\s\S]*)\1$/); if (q) return q[2].replace(/\$?\{[^}]*\}/g, '{}'); const k = e.replace(/\s+as\s+\w+$/, '').match(/^(?:[\w.]+\.)?([A-Za-z_]\w*)$/)?.[1]; return k ? (own.has(k) ? own.get(k) : consts.get(k)) ?? undefined : undefined }
  const path = l => { const s = []; for (const x of l) { const v = lit(x); if (v === undefined) s.push('{}'); else s.push(...v.split('/').filter(Boolean)) } const c = s.filter((_, i) => i % 2 === 0); return !c.length || c[0] === '{}' ? '*' : c.map(x => x === '{}' ? '*' : x).join('/') }
  if (fire) {
    const refs = []; let m
    const before = p => t.slice(Math.max(0, p - 160), p)
    /** Ce que le code fait de cette référence : appelée par une fonction, rangée dans une variable, ou suivie d'une méthode */
    const settle = (tb, p, end, group) => {
      const b = before(p), next = t.slice(end, end + 60).match(/^\s*\)*\s*\.\s*(\w+)\s*\(/)?.[1], call = b.match(/(?:\b(\w+)\s*\.\s*)?\b(\w+)\s*(?:<[^<>()]*>)?\(\s*$/)
      let op = ''; if (next && !/^\s*\)/.test(t.slice(end, end + 10))) op = WRITE[next] ?? (READ.test(next) ? 'r' : ''); if (!op && call) op = WRITE[call[2]] && (call[1] || /Doc$/.test(call[2])) ? WRITE[call[2]] : READ.test(call[2]) ? 'r' : ''
      const v = b.match(/(?:\b(?:const|let|var)\s+)?\b([A-Za-z_]\w*)\s*(?::\s*[\w<>[\]., ]+)?=\s*(?:\(?[\w\s,:.?]*\)?\s*(?::\s*[\w<>]+\s*)?=>\s*)?(?:await\s+)?(?:\w+\(\s*)*$/)?.[1]; if (v) refs.push({ v, p, tb }); else if (/\breturn\s+$/.test(b)) { const h = [...t.slice(Math.max(0, p - 700), p).matchAll(/\b(?:function|def)\s+(\w+)\s*\(|\b(\w+)\s*=\s*(?:async\s*)?\([^()]*\)\s*=>/g)].at(-1), name = h?.[1] ?? h?.[2]; if (name) { refs.push({ v: name, p: 0, tb }); if (!op) return true } }
      if (op) put(tb, op, p); else if (!v || group) put(tb, 'r', p); return !!op }
    // Écriture moderne : collection(db, 'x'), doc(db, 'x', id)
    for (const r of t.matchAll(/(?<![.\w])(collection|collectionGroup|doc)\s*(?:<[^<>()]*>)?\(/g)) { const a = args(t, r.index + r[0].length), f = (a.a[0] ?? '').replace(/!$/, ''); if (!DB.test(f) || a.a.length < 2) continue; if (/\bdef\s+$|function\s+$/.test(before(r.index))) continue
      const b = before(r.index).match(/(?<![.\w])(doc)\s*\(\s*$/), p = b ? r.index - b[0].length : r.index, end = b ? args(t, r.index).end : a.end; settle(r[1] === 'collectionGroup' ? '…/' + (lit(a.a[1]) ?? '*') : path(a.a.slice(1)), p, end) }
    // Écriture serveur et Python : db.collection('x').doc(id).set()
    for (const r of t.matchAll(/([\w.$]+(?:\(\))?(?:\([^()]{0,40}\))?)\s*\.\s*collection(_group|Group)?\s*\(/g)) { let a = args(t, r.index + r[0].length), end = a.end, parts = [a.a[0] ?? '']; if (!/db|firestore|client|store|ref|doc/i.test(r[1])) continue
      for (;;) { const n = t.slice(end, end + 400).match(/^\s*\.\s*(doc|document|collection)\s*\(/); if (!n) break; const x = args(t, end + n[0].length); if (x.end <= end) break; parts.push(x.a[0] ?? '{}'); end = x.end }
      const s = settle(r[2] ? '…/' + (lit(parts[0]) ?? '*') : path(parts.map((x, i) => i % 2 ? '{}' : x)), r.index, end); if (s && /\.get\(|\.stream\(/.test(t.slice(end, end + 200))) { /* déjà compté en lecture */ } }
    // Une référence passée d'une variable à l'autre : a = b.document(x), a = fabrique(x)
    for (let i = 0; i < 3; i++) { const n = refs.length; for (const r of t.matchAll(/\b([A-Za-z_]\w*)\s*=\s*(?:await\s+)?(\w+)\s*(?:\.\s*(?:doc|document|collection)\s*)?\(/g)) { const s = refs.filter(x => x.v === r[2]), k = s.filter(x => x.p < r.index).at(-1) ?? s[0]; if (k && r[1] !== r[2] && !refs.some(x => x.v === r[1] && x.p === r.index)) refs.push({ v: r[1], p: r.index, tb: k.tb }) } if (refs.length === n) break }
    refs.sort((a, b) => a.p - b.p)
    const at = (v, p) => { let best; for (const x of refs) if (x.v === v) { if (x.p < p) best = x; else if (!best) return x } return best }
    const near = (p, max = 2600) => out.filter(x => x.op === 'r').map(x => ({ x, d: p - starts[x.l - 1] })).filter(y => y.d >= 0 && y.d < max).sort((a, b) => a.d - b.d)[0]?.x.t
    // Écritures par une variable : setDoc(ref), batch.update(ref), ref.set(), ref.doc(id).delete()
    for (const r of t.matchAll(/(?<![.\w])(setDoc|addDoc|updateDoc|deleteDoc)\s*(?:<[^<>()]*>)?\(\s*/g)) { const a = args(t, r.index + r[0].length).a[0] ?? ''; if (/\b(collection|doc)\s*(<[^<>]*>)?\(/.test(a)) continue; const v = a.match(/^(\w+)/)?.[1], k = v && at(v, r.index); put(k?.tb ?? (/\.ref(erence)?$/.test(a) ? near(r.index) : undefined) ?? '*', WRITE[r[1]], r.index) }
    for (const r of t.matchAll(/\b(\w*batch\w*|tx|trx|transaction|writer|bulk\w*|t)\s*\.\s*(set|update|delete|create)\s*\(\s*([\w.]+)\s*(?=[,)]|\()/gi)) { if (t[r.index + r[0].length] === '(' && !/^(?!\w*db\.)\w+\.(doc|document)$/i.test(r[3])) continue; const v = r[3].split('.')[0], k = at(v, r.index), sure = !/^t$/.test(r[1]); if (k) put(k.tb, WRITE[r[2]], r.index); else if (sure) put(/\.ref(erence)?$/.test(r[3]) ? near(r.index) ?? '*' : /^(batch|trans|bulk|writer|tx|trx)/i.test(r[1]) && /firestore|firebase|writeBatch|runTransaction|\.batch\(/i.test(t) ? '*' : '', WRITE[r[2]], r.index) }
    // Une référence reçue en paramètre : on sait que le code écrit, pas dans quelle table
    if (/firestore|firebase|\bfs\./i.test(t)) for (const r of t.matchAll(/(?<![.\w])((?:\w*_)?(?:doc_?)?ref|\w*(?:Doc|doc)Ref)\s*\.\s*(set|update|delete)\s*\(/g)) if (!refs.some(x => x.v === r[1])) put('*', WRITE[r[2]], r.index)
    const vars = new Set(refs.map(x => x.v)); if (vars.size) for (const r of t.matchAll(/(?<![.\w])(\w+)((?:\s*\.\s*(?:doc|document)\s*\((?:[^()]|\([^()]*\))*\))?)\s*\.\s*(set|update|delete|add|create|get|stream|where|select|onSnapshot)\s*\(/g)) { if (!vars.has(r[1])) continue; const k = at(r[1], r.index); if (k) put(k.tb, WRITE[r[3]] ?? 'r', r.index) }
    // Lecture par la variable d'une requête
    for (const r of t.matchAll(/(?<![.\w])(getDocs?\w*|onSnapshot|getCountFromServer)\s*\(\s*(\w+)\s*[,)]/g)) { const k = at(r[2], r.index); if (k) put(k.tb, 'r', r.index) }
    // Comptes utilisateurs
    for (const r of t.matchAll(/\b(createUserWithEmailAndPassword|createUser|create_user|importUsers)\s*\(|\b(deleteUser|delete_user|deleteUsers)\s*\(|\b(setCustomUserClaims|set_custom_user_claims|updateUser|update_user)\s*\(/g)) if (/firebase|getAuth|\bauth\b/i.test(t) && !/function\s+$|def\s+$/.test(before(r.index))) put('(comptes)', r[1] ? 'a' : r[2] ? 's' : 'm', r.index)
    if (/firestore\.googleapis\.com/.test(t)) put('*', /documents:commit|documents:batchWrite/.test(t) ? 'm' : 'r', t.indexOf('firestore.googleapis.com'))
  }
  if (supa) for (const r of t.matchAll(/\.from\(\s*([^()]{1,60}?)\s*\)/g)) { if (/Array|Buffer|Object|storage\s*$/.test(t.slice(Math.max(0, r.index - 12), r.index))) continue; const n = t.slice(r.index + r[0].length, r.index + r[0].length + 300).match(/^\s*\.\s*(select|insert|update|upsert|delete)\b/)?.[1]; if (n) put(lit(r[1]) ?? '*', WRITE[n] ?? 'r', r.index) }
  if (sql) for (const [re, op] of [[/\b(?:insert\s+(?:ignore\s+|or\s+\w+\s+)?into|replace\s+into)\s+["`]?(?:public\.)?["`]?(\w+)/gi, 'a'], [/\bupdate\s+(?:public\.)?["`]?(\w+)["`]?\s+set\b/gi, 'm'], [/\bdelete\s+from\s+(?:public\.)?["`]?(\w+)/gi, 's'], [/\bselect\b[^;]{1,500}?\bfrom\s+(?:public\.)?["`]?(\w+)/gi, 'r']]) for (const r of t.matchAll(re)) put(r[1], op, r.index)
  if (prisma) { for (const r of t.matchAll(/\b(?:prisma|db|tx)\.(\w+)\.(create\w*|upsert|update\w*|delete\w*|find\w*|count|aggregate|groupBy)\s*\(/g)) put(r[1], /^create/.test(r[2]) ? 'a' : /^delete/.test(r[2]) ? 's' : /^up/.test(r[2]) ? 'm' : 'r', r.index); for (const r of t.matchAll(/\b(?:db|tx)\s*\.\s*(insert|update|delete)\s*\(\s*(\w+)\s*\)/g)) put(r[2], WRITE[r[1]], r.index); for (const r of t.matchAll(/\.select\([^)]*\)\s*\.\s*from\s*\(\s*(\w+)\s*\)/g)) put(r[1], 'r', r.index) }
  const seen = new Set(); return out.filter(x => { const k = x.t + x.op + x.l; return !seen.has(k) && seen.add(k) })
}
/** Tables que les règles Firestore laissent écrire ou lire sans aucune condition */
export function rulesOf(src) {
  const t = bare(src, false), open = [], stack = []; for (const m of t.matchAll(/\bmatch\s+(\/(?:[^\s{]|\{[^}]*\})+)\s*\{|\ballow\s+([\w\s,]+?)\s*(?::\s*if\s+([^;]+))?;|([{}])/g)) { if (m[1]) stack.push(m[1]); else if (m[4] === '{') stack.push(''); else if (m[4] === '}') stack.pop(); else if (m[2] && (m[3] === undefined || m[3].trim() === 'true')) { const p = stack.join('').replace(/^\/databases\/\{[^}]*\}\/documents/, '').split('/').filter(Boolean), tb = p.filter((_, i) => i % 2 === 0).map(x => x[0] === '{' ? '*' : x).join('/'), ops = m[2].split(',').map(x => x.trim()), w = ops.some(x => /write|create|update|delete/.test(x)); if (tb) open.push({ t: tb, w, ops }) } }
  return { sign: createHash('sha256').update(t.replace(/\s+/g, '')).digest('hex').slice(0, 10), open }
}
const kindOf = f => /(^|\/)(scripts?|migrations?|tools?|seeds?|maintenance|one.?off|archives?)\//i.test(f) || /(^|\/)(seed|migrate|import|backfill|cleanup|fix|audit)[^/]*$/i.test(f) ? 'script' : /(^|\/)(functions|api|server|serveur|backend|netlify|supabase|routes|controllers|services\/server)\//i.test(f) || /\.(py|php)$/.test(f) ? 'serveur' : 'app'

/** Un projet : ses accès, et l'histoire du code qui touche à la base */
export async function project(dir, found, { roots = [], hosts = [] } = {}) {
  const bases = found.filter(x => x.kind === 'base' && x.engine !== 'sqlite'), files = [], rules = [], todo = [['', 0]]; let n = 0, size = 0, pkg = ''
  while (todo.length && n < 30_000) { const [d, k] = todo.shift(); let l = []; try { l = readdirSync(join(dir, d), { withFileTypes: true }) } catch { continue } for (const e of l) { n++; const f = d ? `${d}/${e.name}` : e.name; if (e.isDirectory()) { if (k < 9 && !SKIP.test(e.name) && !roots.includes(join(dir, f))) todo.push([f, k + 1]) } else if (/^firestore.*\.rules$/.test(e.name)) rules.push(f); else if (e.name === 'package.json' && k < 3) { try { pkg += readFileSync(join(dir, f), 'utf8') } catch { /* illisible */ } } else if (CODE.test(e.name) && !TEST.test(f)) files.push(f) } if (n % 500 < l.length) await new Promise(r => setImmediate(r)) }
  const text = new Map(), consts = new Map(), twice = new Set(); for (const f of files) { let s; try { s = statSync(join(dir, f)); if (s.size > 900_000 || (size += s.size) > 90e6) continue; text.set(f, { s: readFileSync(join(dir, f), 'utf8'), at: s.mtime.toISOString() }) } catch { continue } for (const m of text.get(f).s.matchAll(/(?:^|[\s,{(;])([A-Z][A-Z0-9_]{2,})\s*(?::\s*\w+\s*)?[:=]\s*(['"`])([\w-]{2,60})\2/g)) { if (consts.has(m[1]) && consts.get(m[1]) !== m[3]) twice.add(m[1]); consts.set(m[1], m[3]) } }
  for (const x of twice) consts.delete(x)
  const has = e => bases.some(b => b.engine === e), opt = { consts, fire: has('firestore') || /"firebase(-admin)?"/.test(pkg), supa: has('supabase') || /@supabase\//.test(pkg), sql: has('postgres') || has('mysql'), prisma: /"(@prisma\/client|drizzle-orm)"/.test(pkg) }, use = new Map(), calls = [], touched = new Map()
  /** La base visée par ce fichier : celle qu'il nomme, sinon la plus proche dans les dossiers */
  const aim = (f, s, engines) => { const l = bases.filter(b => engines.includes(b.engine)); if (l.length < 2) return l[0]; const said = l.filter(b => s.includes(b.ref)); if (said.length === 1) return said[0]; const score = b => { const a = dirname(b.file).slice(dir.length + 1).split('/').filter(Boolean), c = dirname(f).split('/'); let k = 0; while (k < a.length && a[k] === c[k]) k++; return (k === a.length ? k * 3 : -1) + (/\.env/.test(basename(b.file)) ? 5 : 0) + (b.admin ? 4 : 0) + (/gsc|search|analytic|sheet/i.test(basename(b.file)) ? -9 : 0) + (/(^|\/)(public|static)\//.test(b.file) ? -6 : 0) }; return [...l].sort((a, b) => score(b) - score(a))[0] }
  const go = [[['firestore'], { ...opt, supa: false, sql: false, prisma: false }, opt.fire, /collection|doc\(|firestore|Doc\(|_user|User\(|WithEmail/], [['supabase'], { fire: false, supa: true, consts }, opt.supa, /\.from\(/], [['postgres', 'mysql'], { fire: false, sql: opt.sql, prisma: opt.prisma, consts }, opt.sql || opt.prisma, /select|insert|update|delete|prisma|\bdb\./i]]
  let k = 0; for (const [f, { s }] of text) { if (++k % 60 === 0) await new Promise(r => setImmediate(r)); for (const [engines, o, on, hint] of go) { if (!on || !hint.test(s)) continue; const b = aim(f, s, engines), l = accessIn(s, { ...o, py: f.endsWith('.py') }); if (!l.length) continue; const ref = b ? `${b.engine}|${b.ref}` : `${engines[0]}|?`; for (const x of l) { const key = ref + '|' + x.t; let u = use.get(key); if (!u) use.set(key, u = { base: ref, t: x.t, r: [], a: [], m: [], s: [] }); u[x.op].push({ f, l: x.l, k: kindOf(f) }); const c = touched.get(f) ?? { w: false, t: new Set() }; c.w ||= x.op !== 'r'; c.t.add(x.t); touched.set(f, c) } }
    if (hosts.length) for (const m of s.matchAll(/https?:\/\/([a-z0-9.-]+\.[a-z]{2,})(\/[^\s"'`<>)]*)?/gi)) { const h = m[1].toLowerCase().replace(/^www\./, ''); if (!hosts.includes(h) || calls.length > 200) continue; const b = s.slice(Math.max(0, m.index - 60), m.index); if (/(\bfetch|axios(\.\w+)?|(requests|httpx|client|session)\.\w+|urlopen|Request)\(\s*f?['"`]$/.test(b) || /^\/(api|\.netlify\/functions|functions|wp-json)(\/|$)/.test(m[2] ?? '')) { const l = s.slice(0, m.index).split('\n').length; if (!calls.some(c => c.h === h && c.f === f)) calls.push({ h, f, l }) } } }
  const list = [...touched.keys()], out = { path: dir, bases: [...new Map(bases.map(b => [`${b.engine}|${b.ref}`, { base: `${b.engine}|${b.ref}`, name: b.name, admin: bases.some(x => x.ref === b.ref && x.engine === b.engine && x.admin), from: b.file.startsWith(dir + sep) ? b.file.slice(dir.length + 1) : basename(b.file) }])).values()], use: [...use.values()].map(u => ({ base: u.base, t: u.t, n: { r: u.r.length, a: u.a.length, m: u.m.length, s: u.s.length }, at: Object.fromEntries(['r', 'a', 'm', 's'].map(o => [o, u[o].slice(0, 12)])) })), files: text.size, ...((/"firebase-admin"/.test(pkg) || [...text].some(([f, x]) => f.endsWith('.py') && /\bfirebase_admin\b/.test(x.s))) && { server: true }), part: n >= 30_000 || size > 90e6, calls, rules: rules.slice(0, 3).flatMap(f => { try { return [{ f, ...rulesOf(readFileSync(join(dir, f), 'utf8')) }] } catch { return [] } }), log: [], dirty: [], people: [] }
  const watch = [...list, ...rules]; if (!watch.length) return out
  const top = (await git(dir, ['rev-parse', '--show-prefix']))
  if (top === null) { out.dirty = watch.map(f => ({ f, at: text.get(f)?.at ?? '', w: !!touched.get(f)?.w || rules.includes(f), t: [...touched.get(f)?.t ?? []].slice(0, 6) })).filter(x => x.at).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 12); out.nogit = true; return out }
  const pre = top.trim(), some = watch.slice(0, 600), spec = ['--', ...some], [raw, chg, away, st, origin] = await Promise.all([git(dir, ['log', '-n', '300', '--no-merges', '--since=2 years', '--format=%x1e%H%x1f%an%x1f%aI%x1f%s', '--name-only', ...spec]), git(dir, ['log', '-n', '300', '--no-merges', '--since=2 years', '--format=%H', '-G', '(setDoc|addDoc|updateDoc|deleteDoc|\\.(set|add|update|delete|create|insert|upsert)\\(|INSERT INTO|allow [a-z, ]*(write|create|update|delete))', ...spec], 30_000), git(dir, ['log', '-n', '500', '--format=%H', 'HEAD', '--not', '--remotes']), git(dir, ['status', '--porcelain', '-uall', ...spec]), git(dir, ['remote', 'get-url', 'origin'])])
  const wr = new Set((chg ?? '').split('\n').filter(Boolean)), un = new Set((away ?? '').split('\n').filter(Boolean)), who = new Map()
  out.repo = origin?.match(/github\.com[/:]([\w-]+\/[\w.-]+?)(?:\.git)?\s*$/i)?.[1]
  for (const x of (raw ?? '').split('\x1e').slice(1)) { const [h, ...fs] = x.split('\n'), [sha, name, at, msg] = h.split('\x1f'), f = fs.filter(Boolean).map(y => y.startsWith(pre) ? y.slice(pre.length) : y), w = wr.has(sha), tb = new Set(f.flatMap(y => [...touched.get(y)?.t ?? []])); out.log.push({ sha: sha.slice(0, 8), who: name, at, msg: msg.slice(0, 160), w, sent: !!origin && !un.has(sha), f: f.slice(0, 8), n: f.length, t: [...tb].slice(0, 12), ...(f.some(y => rules.includes(y)) && { rules: true }) }); const p = who.get(name) ?? { who: name, n: 0, w: 0, last: at }; p.n++; if (w) p.w++; if (at > p.last) p.last = at; who.set(name, p) }
  out.people = [...who.values()].sort((a, b) => b.w - a.w || b.n - a.n); out.log = out.log.slice(0, 80)
  for (const x of (st ?? '').split('\n').filter(Boolean)) { const g = x.slice(3).split(' -> ').pop().replace(/^"|"$/g, ''), f = g.startsWith(pre) ? g.slice(pre.length) : g; let at = ''; try { at = statSync(join(dir, f)).mtime.toISOString() } catch { /* supprimé */ } out.dirty.push({ f, at, w: !!touched.get(f)?.w || rules.includes(f), t: [...touched.get(f)?.t ?? []].slice(0, 6), ...(x.startsWith('??') && { fresh: true }) }) }
  out.dirty.sort((a, b) => b.at.localeCompare(a.at)); out.dirtyN = out.dirty.length; out.dirty = out.dirty.slice(0, 40); return out
}

/** Tous les projets : mémoire courte, et souvenir de ce qui était déjà connu pour signaler un nouvel accès */
export function links({ within, file = join(homedir(), '.yak-liens.json'), now = () => Date.now() } = {}) {
  let last = null, busy = null
  return { async scan(list, { hosts = [], fresh = false } = {}) {
    const key = JSON.stringify([list.map(x => x.path), hosts]); if (!fresh && last && last.key === key && now() - last.at < 10 * 60_000) return last.v; if (busy) return busy
    return busy = (async () => {
      const roots = list.map(x => x.path), got = []; let i = 0
      await Promise.all(Array.from({ length: 4 }, async () => { while (i < list.length) { const x = list[i++]; try { const { found } = await within(x.path), r = await project(x.path, found, { roots: roots.filter(y => y !== x.path), hosts }); if (r.use.length || r.bases.length || r.calls.length) got.push({ name: x.name, ...r }) } catch { /* dossier illisible */ } } }))
      got.sort((a, b) => roots.indexOf(a.path) - roots.indexOf(b.path)); let old = null; try { old = JSON.parse(readFileSync(file, 'utf8')) } catch { /* première fois */ }
      const day = new Date(now()).toISOString(), seen = { ...old?.seen }, known = new Set(old?.apps ?? []), news = []
      for (const a of got) for (const u of a.use) { const w = u.n.a + u.n.m + u.n.s > 0, k = [a.repo ?? a.path, u.base, u.t, w ? 'w' : 'r'].join('|'); if (!(k in seen)) seen[k] = old ? day : ''; if (seen[k] && now() - Date.parse(seen[k]) < 14 * 864e5) news.push({ path: a.path, base: u.base, t: u.t, w, at: seen[k], ...(!known.has(a.repo ?? a.path) && { app: true }) }) }
      try { writeFileSync(file, JSON.stringify({ seen, apps: [...new Set([...known, ...got.map(a => a.repo ?? a.path)])] }), { mode: 0o600 }) } catch { /* dossier protégé */ }
      const v = { at: day, apps: got, news: news.slice(0, 60) }; last = { key, at: now(), v }; return v
    })().finally(() => { busy = null })
  } }
}
