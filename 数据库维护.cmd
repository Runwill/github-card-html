@echo off
setlocal
cd /d "%~dp0"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\database-maintenance.ps1" -Action Menu
set "exitCode=%errorlevel%"
echo.
if not "%exitCode%"=="0" echo Database maintenance failed with exit code %exitCode%.
pause
exit /b %exitCode%
