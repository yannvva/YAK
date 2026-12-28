@echo off
setlocal
cd /d "%~dp0"
title YAK vers GitHub
where git >nul 2>nul || (echo Git manque. Installe-le : winget install Git.Git & goto fin)
if not exist .git git init -b main || goto rate
git config user.name >nul || git config user.name "yannvva"
git config user.email >nul || git config user.email "yannvva@users.noreply.github.com"
git remote get-url origin >nul 2>nul || git remote add origin https://github.com/yannvva/YAK.git || goto rate
git add -A || goto rate
git diff --cached --quiet || git commit -q -m "YAK : tableau de bord, projets, partages" || goto rate
git fetch -q origin || goto rate
git rev-parse -q --verify origin/main >nul 2>nul && (git merge -q --no-edit --allow-unrelated-histories -X ours origin/main || goto rate)
git push -u origin main || goto rate
echo.
echo Envoye : https://github.com/yannvva/YAK
start "" https://github.com/yannvva/YAK
goto fin
:rate
echo.
echo Pas envoye, rien n'a ete ecrase. Copie-moi le message ci-dessus.
:fin
echo.
pause
