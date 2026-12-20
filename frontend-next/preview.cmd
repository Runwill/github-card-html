@echo off
setlocal
cd /d "%~dp0" || exit /b 1
set "login=http://127.0.0.1:5500/next/login"
curl.exe --noproxy "*" -fsS --max-time 3 "%login%" 2>nul | findstr /L /C:"/next/src/main.tsx" >nul
if not errorlevel 1 (
    start "" "%login%"
    exit /b 0
)
if not exist "node_modules\vite\bin\vite.js" (
    echo Run npm ci in frontend-next first.
    pause
    exit /b 1
)
call npm.cmd run dev -- --open /next/login
if errorlevel 1 pause
