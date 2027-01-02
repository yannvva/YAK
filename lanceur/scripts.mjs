// Fichiers de lancement créés par YAK, un par projet de cet ordinateur. Le bouton « Lancer » et le double-clic utilisent le même fichier.
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { isAbsolute, join, relative, resolve } from 'node:path'
/** Texte mis entre guillemets simples : rien de ce qu'il contient n'est exécuté */
const q = s => `'${String(s).replace(/'/g, `'\\''`)}'`
export const REPO = /^[\w-]{1,80}\/(?!\.{1,2}$)[\w.-]{1,120}$/
/** Vérifie le projet et rend le contenu du fichier. Un dossier absent n'est créé que dans ton dossier personnel. */
export function script({ name = '', path, repo = '', run = '', expo = '' }, home) {
  if (typeof path !== 'string' || !isAbsolute(path) || /[\0\r\n]/.test(path)) throw new Error('Donne le chemin complet du dossier')
  const dir = resolve(path), r = relative(home, dir); if (!existsSync(dir) && (!r || r.startsWith('..') || isAbsolute(r) || /^\.|^Library(\/|$)/.test(r))) throw new Error('Un nouveau dossier se crée seulement dans ton dossier personnel')
  if (repo && !REPO.test(repo)) throw new Error('Dépôt GitHub non reconnu'); if (run && !/^(?!-)[\w:.-]{1,60}$/.test(run)) throw new Error('Nom de script non reconnu')
  const extra = { '': '', go: ' --go', dev: ' --dev-client', 'go-tunnel': ' --go --tunnel', 'dev-tunnel': ' --dev-client --tunnel' }[expo]; if (extra === undefined) throw new Error('Mode de test non reconnu')
  return `#!/bin/bash
# Créé par YAK pour lancer ${String(name).replace(/[^\p{L}\p{N} .()-]/gu, '').slice(0, 60)}. Il est refait à chaque lancement : ne le modifie pas.
DOSSIER=${q(dir)}
DEPOT=${q(repo)}
SCRIPT=${q(run)}
etape() { echo; echo "» $*"; }
arret() { echo; echo "ARRÊT : $*"; [ -t 0 ] && read -r -p "Appuie sur Entrée pour fermer."; exit 1; }
export PATH="$PATH:/opt/homebrew/bin:/usr/local/bin" GIT_TERMINAL_PROMPT=0
command -v node >/dev/null || { [ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh"; }

if [ ! -d "$DOSSIER" ] || [ -z "$(ls -A "$DOSSIER" 2>/dev/null)" ]; then
  [ -n "$DEPOT" ] || arret "le dossier est absent et aucun dépôt GitHub n'est indiqué dans la fiche du projet."
  command -v git >/dev/null || arret "Git manque sur cet ordinateur."
  etape "Téléchargement de la dernière version depuis GitHub ($DEPOT)"
  mkdir -p "$(dirname "$DOSSIER")" && git clone "https://github.com/$DEPOT.git" "$DOSSIER" || arret "téléchargement impossible. Si le dépôt est privé, connecte d'abord Git à GitHub sur cet ordinateur."
  NEUF=1
fi
cd "$DOSSIER" || arret "dossier illisible."
[ -n "$NEUF" ] && [ -f .env.example ] && [ ! -f .env ] && [ ! -f .env.local ] && echo "Attention : ce projet attend un fichier .env, jamais mis sur GitHub. Recopie le tien si le démarrage échoue."

if { [ -z "$SCRIPT" ] || [ "$SCRIPT" = start.sh ]; } && [ -f start.sh ]; then etape "Démarrage avec start.sh"; exec /bin/bash start.sh; fi
[ -f package.json ] || arret "rien à lancer ici : ni start.sh, ni package.json."
command -v node >/dev/null || arret "Node.js manque. Installe-le depuis https://nodejs.org."
if [ -f .nvmrc ] && [ -s "$HOME/.nvm/nvm.sh" ]; then . "$HOME/.nvm/nvm.sh"; nvm use >/dev/null 2>&1 || echo "La version de Node.js demandée par ce projet ($(tr -d '\\n' < .nvmrc)) n'est pas installée : essai avec $(node -v)."; fi
if [ -f pnpm-lock.yaml ]; then OUTIL=pnpm; elif [ -f yarn.lock ]; then OUTIL=yarn; else OUTIL=npm; fi
if command -v "$OUTIL" >/dev/null; then LANCE=("$OUTIL"); else LANCE=(npx -y "$OUTIL"); fi
if [ ! -d node_modules ]; then
  etape "Installation des dépendances avec $OUTIL, quelques minutes la première fois"
  if [ "$OUTIL" != npm ]; then "\${LANCE[@]}" install; elif [ -f package-lock.json ]; then npm ci --no-audit --no-fund || npm install --no-package-lock --no-audit --no-fund; else npm install --no-package-lock --no-audit --no-fund; fi || arret "l'installation a échoué."
fi
[ -n "$SCRIPT" ] || SCRIPT=$(node -p 'const s=require("./package.json").scripts||{};["dev","develop","start","serve"].find(k=>s[k])||""')
[ -n "$SCRIPT" ] || arret "aucun script de démarrage dans package.json."
etape "Démarrage : $SCRIPT"
${extra ? `etape "Application Expo : ouvre le code QR affiché dans YAK"\n[ "$OUTIL" = npm ] && set -- -- || set --\nexec "\${LANCE[@]}" run "$SCRIPT" "$@"${extra}` : 'exec "${LANCE[@]}" run "$SCRIPT"'}
`
}
/** Écrit le fichier dans le dossier « lanceurs » de YAK et rend son chemin */
export function write(p, home, where) {
  const body = script(p, home), file = join(where, 'Lancer ' + (String(p.name || p.id).normalize('NFC').replace(/[^\p{L}\p{N} ._-]/gu, '').trim().replace(/^\.+/, '').slice(0, 60) || 'projet') + '.command')
  mkdirSync(where, { recursive: true }); writeFileSync(file, body, { mode: 0o755 }); return file
}
