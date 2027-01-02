#!/bin/bash
# Démarre YAK sur Mac et ouvre http://localhost:5173
# YAK tourne ensuite en arrière-plan : cette fenêtre peut être fermée. Pour l'arrêter : Réglages, « YAK sur cet ordinateur ».
cd "$(dirname "$0")" || exit 1
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
[ -s "$HOME/.nvm/nvm.sh" ] && . "$HOME/.nvm/nvm.sh"
journal="$HOME/Library/Logs/YAK.log"; adresse="http://localhost:${YAK_PORT:-5173}"; fond=
# « --ici » : déjà en arrière-plan. macOS le fait aussi quand YAK démarre avec la session.
[ "$1" = "--ici" ] || [ "$XPC_SERVICE_NAME" = "fr.yak.poste" ] && fond=1
fin() { [ -n "$fond" ] && exit "${1:-0}"; echo; read -r -p "Appuie sur Entrée pour fermer."; exit "${1:-0}"; }
command -v node >/dev/null || { echo "Node.js manque. Installe-le depuis https://nodejs.org, puis relance ce fichier."; fin 1; }
[ "$(node -p 'process.versions.node.split(".")[0]')" -ge 22 ] || { echo "Node.js $(node -v) est trop ancien : installe la version 22 ou plus récente depuis https://nodejs.org."; fin 1; }
if [ ! -f poste/serveur.mjs ]; then
  echo "Première ouverture : YAK se prépare, une minute environ."
  { [ -d node_modules ] || npm ci; } && npm run poste || { echo "La préparation a échoué. Copie le message ci-dessus."; fin 1; }
fi
if [ -z "$fond" ]; then
  mkdir -p "$(dirname "$journal")"
  # Journal gardé court : les 2000 dernières lignes
  [ -f "$journal" ] && tail -n 2000 "$journal" > "$journal.tmp" && mv "$journal.tmp" "$journal"
  # Une session à part : fermer le Terminal ne touche plus YAK
  if command -v perl >/dev/null; then perl -e 'use POSIX; exit 0 if fork; POSIX::setsid(); exec @ARGV' /bin/bash "./$(basename "$0")" --ici >>"$journal" 2>&1 </dev/null
  else nohup /bin/bash "./$(basename "$0")" --ici >>"$journal" 2>&1 </dev/null & fi
  for _ in $(seq 1 40); do
    if curl -s -m 2 "$adresse/__yak/etat" | grep -q '"yak":true'; then echo "YAK est ouvert : $adresse"; echo "Tu peux fermer cette fenêtre, YAK continue. Pour l'arrêter : Réglages, « YAK sur cet ordinateur »."; exit 0; fi
    sleep 0.5
  done
  echo "YAK n'a pas démarré. Copie ces lignes :"; tail -n 15 "$journal"; fin 1
fi
trap '' HUP
suite=; chutes=0
while :; do
  debut=$SECONDS
  YAK_FOND=1 node poste/serveur.mjs $suite; code=$?
  [ $code -eq 0 ] && exit 0
  suite=--suite
  [ $code -eq 75 ] && continue
  # Arrêt imprévu : YAK se relance seul, sauf s'il retombe aussitôt trois fois
  [ $((SECONDS - debut)) -gt 120 ] && chutes=0
  chutes=$((chutes + 1)); echo "$(date '+%d/%m %H:%M') YAK s'est arrêté (code $code), essai $chutes sur 3."
  [ $chutes -ge 3 ] && exit 1
  sleep 3
done
