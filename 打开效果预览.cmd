@echo off
chcp 65001 >nul
cd /d "%~dp0"
set "ELECTRON_RUN_AS_NODE="
where node >nul 2>&1
if errorlevel 1 (
  echo [未检测到 Node.js] 请先安装 Node.js >= 20（https://nodejs.org/）。
  pause
  exit /b 1
)
if not exist "node_modules\electron\dist\electron.exe" (
  echo 检测到未安装 Electron 依赖，正在执行 npm install...
  call npm install --no-audit --no-fund
  if errorlevel 1 (
    echo 默认源失败，尝试切换国内镜像下载 Electron...
    set "ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/"
    call npm install --no-audit --no-fund
  )
  if errorlevel 1 (
    pause
    exit /b 1
  )
)
start "" "%~dp0node_modules\electron\dist\electron.exe" "%~dp0." --splash-now
