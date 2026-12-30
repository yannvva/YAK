@echo off
setlocal
chcp 65001 >nul
cd /d "%~dp0"
title Surveillance en ligne de YAK
where node >nul 2>nul || (echo Node.js manque. Installe-le : winget install OpenJS.NodeJS.LTS, puis relance ce fichier. & goto fin)
node scripts\surveillance.mjs %1
:fin
echo.
pause
