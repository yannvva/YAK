// Relie YAK à ton projet Supabase : écrit .env.local et prépare le fichier SQL avec ton adresse.
import { createInterface } from 'node:readline'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: false }), lines = rl[Symbol.asyncIterator]()
const ask = async q => { console.log('\n' + q); const l = await lines.next(); return l.done ? '' : l.value.trim() }, stop = m => { console.error('\n' + m); process.exit(1) }
const url = (await ask('Adresse du projet (Supabase, Project Settings, Data API), par exemple https://abcd.supabase.co')).replace(/\/+$/, '').replace(/\/rest\/v1$/, '')
if (!/^https:\/\/[a-z0-9-]+\.supabase\.(co|in)$|^https:\/\/[^\s/]+$/.test(url)) stop('Adresse non reconnue.')
const key = await ask('Clé publique (Project Settings, API Keys) : « publishable » ou « anon »')
const role = (() => { try { return JSON.parse(Buffer.from(key.split('.')[1], 'base64url')).role } catch { return '' } })()
if (/^sb_secret_/.test(key) || role === 'service_role') stop('STOP : c’est la clé secrète. Elle donne tous les droits et ne doit jamais aller dans une application. Prends la clé « publishable » ou « anon ».')
if (!/^sb_publishable_/.test(key) && role !== 'anon') stop('Clé non reconnue. Elle commence par sb_publishable_ ou par eyJ.')
const email = (await ask('Ton adresse e-mail : ce compte sera superadmin')).toLowerCase()
if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) stop('Adresse e-mail non reconnue.')
rl.close()
const keep = existsSync('.env.local') ? readFileSync('.env.local', 'utf8').split('\n').filter(l => l && !/^VITE_SUPABASE_(URL|KEY)=/.test(l)) : ['VITE_SUPABASE_GOOGLE=0', 'VITE_GOOGLE_CLIENT_ID=']
writeFileSync('.env.local', [`VITE_SUPABASE_URL=${url}`, `VITE_SUPABASE_KEY=${key}`, ...keep].join('\n') + '\n')
writeFileSync('supabase/a-lancer.sql', readFileSync('supabase/schema.sql', 'utf8').replaceAll('ADRESSE_SUPERADMIN', email))
console.log(`\nC’est prêt.\n1. Ouvre supabase/a-lancer.sql, copie tout, colle-le dans Supabase, SQL Editor, puis Run.\n2. Lance « npm run dev », puis crée ton compte avec ${email}.`)
