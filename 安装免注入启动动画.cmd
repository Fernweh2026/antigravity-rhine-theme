@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "ELECTRON_RUN_AS_NODE="
where node >nul 2>&1
if errorlevel 1 (
  echo.
  echo [未检测到 Node.js] 请先安装 Node.js 20 或以上版本：
  echo   https://nodejs.org/
  echo 安装完成后重新双击本脚本即可。
  echo.
  pause
  exit /b 1
)
node scripts\install.mjs
if errorlevel 1 (
  echo.
  echo 安装未完成，请查看上方报错信息。
  pause
  exit /b 1
)
echo.
pause
