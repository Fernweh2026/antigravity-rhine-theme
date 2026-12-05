@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "ELECTRON_RUN_AS_NODE="
node scripts\install.mjs
if errorlevel 1 (
  echo.
  echo 安装未完成，请查看上方报错信息。
  pause
  exit /b 1
)
echo.
pause
