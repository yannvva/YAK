/* Prépare « poste/ » : la page et le service en fichiers prêts, pour démarrer sans npm install */
import { build } from 'vite'
import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
rmSync('poste', { recursive: true, force: true }); mkdirSync('poste')
await build({ mode: 'poste', logLevel: 'warn', build: { outDir: 'poste/app', emptyOutDir: true } })
await build({ configFile: false, logLevel: 'warn', publicDir: false, ssr: { noExternal: true, target: 'node' }, build: { ssr: 'lanceur/serveur.mjs', outDir: 'poste', emptyOutDir: false, target: 'node20', minify: false, rolldownOptions: { output: { entryFileNames: 'serveur.mjs', codeSplitting: false, format: 'es' } } } })
for (const f of ['_headers', 'sw.js']) rmSync('poste/app/' + f, { force: true })
writeFileSync('poste/version.json', JSON.stringify({ version: JSON.parse(readFileSync('package.json', 'utf8')).version, assets: readdirSync('poste/app/assets') }))
