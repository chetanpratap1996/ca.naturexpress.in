@echo off
cd /d "%~dp0"
echo Installing NatureXpress Nightly Tally Sync (runs daily at 10:00 PM)...
schtasks /Create /TN "NatureXpressTallySync" /TR "cmd /c cd /d \"%~dp0\" && node tally-connector.mjs --once" /SC DAILY /ST 22:00 /F
if %ERRORLEVEL% EQU 0 (
  echo [OK] Scheduled task "NatureXpressTallySync" installed successfully.
) else (
  echo [ERROR] Please right-click and "Run as administrator" if Access Denied.
)
pause
