@echo off
cd /d "%~dp0"
if not exist .env (echo Chybi soubor .env & pause & exit /b)
node --env-file=.env server.js
pause
