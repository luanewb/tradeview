@echo off
setlocal EnableExtensions

set "SCRIPT_DIR=%~dp0"
for %%I in ("%SCRIPT_DIR%..") do set "PROJECT_DIR=%%~fI"

pushd "%PROJECT_DIR%" || exit /b 1

if not exist "logs" mkdir "logs"

netstat -ano | findstr /R /C:":8765 .*LISTENING" >nul 2>&1
if "%ERRORLEVEL%"=="0" (
  popd
  exit /b 0
)

if not defined MT5_TERMINAL_PATH set "MT5_TERMINAL_PATH=C:\Program Files\FTMO Global Markets MT5 Terminal\terminal64.exe"

set "PYTHON_EXE=C:\Users\bills\AppData\Local\Programs\Python\Python313\python.exe"
if not exist "%PYTHON_EXE%" set "PYTHON_EXE=python"

echo [%DATE% %TIME%] Starting TradeView MT5 Bridge on http://127.0.0.1:8765>> "logs\mt5-bridge.log"
"%PYTHON_EXE%" "mt5_bridge\server.py">> "logs\mt5-bridge.log" 2>&1

popd
exit /b %ERRORLEVEL%
