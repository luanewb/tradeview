@echo off
setlocal
title Enable TradeView Auto-Start
echo Installing TradeView Windows auto-start (MT5 FTMO + Vite + MT5 Bridge + Cloudflare Tunnel)...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install-autostart.ps1"
set "EXIT_CODE=%ERRORLEVEL%"
echo.
if "%EXIT_CODE%"=="0" (
  echo Done! TradeView will now start silently in the background every time Windows boots.
) else (
  echo Failed with error code %EXIT_CODE%. Check logs\server.log and logs\cloudflared.log.
)
echo.
pause
exit /b %EXIT_CODE%
