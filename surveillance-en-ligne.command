#!/bin/bash
# Installe la surveillance en ligne depuis un Mac
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh"
if command -v node >/dev/null; then node scripts/surveillance.mjs "$@"; else echo "Node.js manque. Installe-le depuis https://nodejs.org, puis relance ce fichier."; fi
echo; read -r -p "Appuie sur Entrée pour fermer."
