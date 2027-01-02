/* Installe la surveillance en ligne dans ton projet Supabase, sans rien taper de technique.
   Ta connexion se fait sur la page de Supabase ; ce programme ne voit ni ton mot de passe ni ta clé secrète. */
import { spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { copyFileSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createInterface } from 'node:readline/promises'

const stop = m => { console.error('\n' + m); process.exit(1) }, say = (n, t) => console.log(`\n[${n}] ${t}`)
const env = (() => { try { return readFileSync('.env.local', 'utf8') } catch { return '' } })(), url = env.match(/^\s*VITE_SUPABASE_URL\s*=\s*["']?([^\s"']+)/m)?.[1] ?? '', ref = url.match(/^https:\/\/([a-z0-9]{20})\.supabase\.co\/?$/)?.[1]
if (!ref) stop('YAK n’est pas relié à un projet Supabase sur cet ordinateur : la ligne VITE_SUPABASE_URL manque dans .env.local.')
// Arguments fixes ou vérifiés plus haut : rien de saisi ne passe dans la ligne de commande
const cli = (args, quiet) => { const r = spawnSync(`npx --yes supabase@2 ${args}`, { shell: true, stdio: quiet ? 'pipe' : 'inherit', encoding: 'utf8' }); return { ok: r.status === 0, out: `${r.stdout ?? ''}${r.stderr ?? ''}` } }
const dir = mkdtempSync(join(tmpdir(), 'yak-')), file = (n, t) => { const f = join(dir, n); writeFileSync(f, t, { mode: 0o600 }); return `"${f}"` }, off = process.argv[2] === 'arreter'
process.on('exit', () => rmSync(dir, { recursive: true, force: true }))
const login = () => { if (cli('projects list', true).ok) return; console.log('Une page Supabase va s’ouvrir. Connecte-toi, puis recopie ici le code affiché.'); if (!cli('login').ok) stop('Connexion à Supabase non terminée. Relance ce fichier quand tu veux.') }

console.log(`Surveillance en ligne de YAK\nProjet Supabase : ${ref}`)
say(1, 'Connexion à Supabase (la première fois, le téléchargement prend une minute)'); login()
if (!cli('projects list', true).out.includes(ref)) stop(`Ce compte Supabase ne contient pas le projet ${ref}. Déconnecte-toi avec « npx supabase@2 logout », puis relance avec le bon compte.`)
if (off) { if (!cli(`db query --linked --project-ref ${ref} -f ${file('arret.sql', "select cron.unschedule('yak-surveillance');")}`).ok) stop('Arrêt non confirmé. La surveillance était peut-être déjà arrêtée.'); console.log('\nSurveillance en ligne arrêtée.'); process.exit(0) }

const rl = createInterface({ input: process.stdin, output: process.stdout }), phone = !/^n/i.test((await rl.question('\nRecevoir les pannes sur ton téléphone avec l’application gratuite ntfy ? (O/n) ')).trim()); rl.close()
const pass = randomBytes(32).toString('hex'), topic = `yak-${randomBytes(12).toString('hex')}`, alert = `https://ntfy.sh/${topic}`
say(2, 'Installation du programme de contrôle'); for (const f of ['record.js', 'watch.js', 'check.js', 'audit.js']) copyFileSync('commun/' + f, 'supabase/functions/surveillance/' + f)
if (!cli(`functions deploy surveillance --project-ref ${ref} --use-api --no-verify-jwt`).ok) stop('Le programme n’a pas pu être envoyé. Copie-moi le message ci-dessus.')
say(3, 'Mot de passe entre ta base et le programme'); if (!cli(`secrets set --project-ref ${ref} --env-file ${file('s.env', `YAK_CRON=${pass}\n${phone ? `ALERT_URL=${alert}\n` : ''}`)}`, true).ok) stop('Le mot de passe n’a pas pu être enregistré.')
say(4, 'Passage automatique toutes les 30 minutes'); const sql = readFileSync('supabase/surveillance.sql', 'utf8').replace(/^--.*$/gm, '').replaceAll('MON-PROJET', ref).replaceAll('MOT-DE-PASSE-CRON', pass), q = cli(`db query --linked --project-ref ${ref} -f ${file('cron.sql', sql)}`, true); if (!q.ok) stop(`La base a refusé le passage automatique :\n${q.out.replaceAll(pass, '***').slice(0, 600)}`)

say(5, 'Premier passage'); let r, err = ''; for (let i = 0; i < 5; i++) { try { r = await fetch(`https://${ref}.supabase.co/functions/v1/surveillance`, { method: 'POST', headers: { 'x-yak': pass }, signal: AbortSignal.timeout(130_000) }); if (r.ok) break; err = `${r.status} ${(await r.text()).slice(0, 200)}` } catch (e) { err = e.message } await new Promise(x => setTimeout(x, 4000)) }
if (!r?.ok) stop(`Tout est installé, mais le premier passage a échoué : ${err}. Il sera retenté dans 30 minutes au plus.`)
const n = (await r.json()).sites; console.log(`${n} site${n > 1 ? 's' : ''} contrôlé${n > 1 ? 's' : ''}. YAK surveille maintenant tes sites, même ordinateur éteint.`)
if (phone) { await fetch(alert, { method: 'POST', body: 'Les alertes de YAK arrivent ici.', headers: { title: 'YAK' } }).catch(() => {}); console.log(`\nSur ton téléphone :\n1. Installe l’application ntfy (App Store ou Google Play).\n2. Touche + et recopie ce nom exact, puis abonne-toi :\n\n   ${topic}\n\nGarde ce nom pour toi : il suffit pour lire tes alertes.`) }
