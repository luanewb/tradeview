@echo off
setlocal
title Disable TradeView Auto-Start
echo Removing TradeView Windows auto-start and stopping background services...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\uninstall-autostart.ps1"
set "EXIT_CODE=%ERRORLEVEL%"
echo.
if "%EXIT_CODE%"=="0" (
  echo Done! TradeView auto-start has been disabled and stopped.
) else (
  echo Finished with error code %EXIT_CODE%.
)
echo.
pause
exit /b %EXIT_CODE%
