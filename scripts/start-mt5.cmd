@echo off
setlocal EnableExtensions

set "SCRIPT_DIR=%~dp0"
for %%I in ("%SCRIPT_DIR%..") do set "PROJECT_DIR=%%~fI"

pushd "%PROJECT_DIR%" || exit /b 1

if not exist "logs" mkdir "logs"

if not defined MT5_TERMINAL_PATH set "MT5_TERMINAL_PATH=C:\Program Files\FTMO Global Markets MT5 Terminal\terminal64.exe"

powershell -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%SCRIPT_DIR%start-mt5.ps1"

popd
exit /b %ERRORLEVEL%
