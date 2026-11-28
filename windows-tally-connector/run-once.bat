@echo off
cd /d "%~dp0"
echo [NatureXpress] Running one-time TallyPrime Trial Balance Sync...
node tally-connector.mjs --once
if %ERRORLEVEL% NEQ 0 (
  echo [ERROR] Sync failed. Check tally-connector.log for details.
  pause
  exit /b 1
)
echo [OK] Sync complete.
pause
