@echo off
chcp 65001 >nul
cd /d "%~dp0"
node scripts\preview-server.mjs --open
echo.
pause
