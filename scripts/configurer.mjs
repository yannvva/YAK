// Relie l'application à ton projet Firebase : écrit .env.local, .firebaserc et ton adresse dans les règles.
import { createInterface } from 'node:readline'
import { readFileSync, writeFileSync } from 'node:fs'

const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: false })
const lines = rl[Symbol.asyncIterator]()
const read = async () => { const l = await lines.next(); return l.done ? null : l.value }
const stop = m => { console.error('\n' + m); process.exit(1) }

console.log('Colle le bloc firebaseConfig (console Firebase, Paramètres du projet, Tes applications, Web),\nde « const firebaseConfig = { » jusqu’à « }; », puis Entrée :\n')
let block = ''
for (let l; (l = await read()) !== null;) { block += l + '\n'; if (l.includes('}')) break }
const get = k => block.match(new RegExp(`["']?${k}["']?\\s*:\\s*["']([^"'\\s]+)["']`))?.[1] ?? ''
const cfg = { API_KEY: get('apiKey'), AUTH_DOMAIN: get('authDomain'), PROJECT_ID: get('projectId'), STORAGE_BUCKET: get('storageBucket'), MESSAGING_SENDER_ID: get('messagingSenderId'), APP_ID: get('appId') }
for (const k of ['API_KEY', 'AUTH_DOMAIN', 'PROJECT_ID', 'APP_ID']) if (!cfg[k]) stop(`Il manque ${k} dans le bloc collé. Recommence en copiant tout le bloc.`)

console.log('\nTon adresse e-mail (la seule qui pourra se connecter) :')
const email = ((await read()) ?? '').trim().toLowerCase()
if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) stop('Adresse e-mail non reconnue.')
rl.close()

writeFileSync('.env.local', Object.entries(cfg).map(([k, v]) => `VITE_FIREBASE_${k}=${v}`).join('\n') + `\nVITE_OWNER_EMAIL=${email}\nVITE_FICHIERS=0\nVITE_MAIL=0\n`)
writeFileSync('functions/.env', `OWNER_EMAIL=${email}\n`)
writeFileSync('.firebaserc', JSON.stringify({ projects: { default: cfg.PROJECT_ID } }, null, 2) + '\n')
for (const f of ['firestore.rules', 'storage.rules']) writeFileSync(f, readFileSync(f, 'utf8').replace(/(email\.lower\(\) == ')[^']*'/, `$1${email}'`))
console.log(`\nC’est relié au projet ${cfg.PROJECT_ID}, réservé à ${email}.`)
