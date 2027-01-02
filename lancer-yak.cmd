@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title YAK
where node >nul 2>nul || (echo Node.js manque. Installe-le : winget install OpenJS.NodeJS.LTS, puis relance ce fichier. & goto fin)
if exist poste\serveur.mjs goto depart
echo Premiere ouverture : YAK se prepare, une minute environ.
if not exist node_modules call npm ci || (echo La preparation a echoue. Copie-moi le message ci-dessus. & goto fin)
call npm run poste || (echo La preparation a echoue. Copie-moi le message ci-dessus. & goto fin)
:depart
set SUITE=
:pret
node poste\serveur.mjs %SUITE%
if %errorlevel%==75 (set SUITE=--suite & goto pret)
if not %errorlevel%==0 echo YAK s'est arrete. Copie-moi le message ci-dessus.
:fin
echo.
pause
