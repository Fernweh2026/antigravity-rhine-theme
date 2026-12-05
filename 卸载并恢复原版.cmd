@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "ELECTRON_RUN_AS_NODE="
where node >nul 2>&1
if errorlevel 1 (
  echo [未检测到 Node.js] 请先安装 Node.js >= 20（https://nodejs.org/）后再执行卸载。
  pause
  exit /b 1
)
node scripts\uninstall.mjs
echo.
pause
