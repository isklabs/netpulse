@echo off
setlocal
cd /d "%~dp0"
where npm >nul 2>nul
if errorlevel 1 (
  echo Node.js/npm was not found. Install Node.js 20+ and retry.
  pause
  exit /b 1
)
call npm.cmd run start:open
if errorlevel 1 pause
endlocal
