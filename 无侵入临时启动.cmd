@echo off
chcp 65001 >nul
set "AGY_EXE=%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe"
if not exist "%AGY_EXE%" (
  echo Antigravity.exe not found: %AGY_EXE%
  pause
  exit /b 1
)
set "NODE_OPTIONS=--require %~dp0src\main-hook.js"
start "" "%AGY_EXE%"
