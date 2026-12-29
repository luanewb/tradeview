@echo off
setlocal EnableExtensions

set "SCRIPT_DIR=%~dp0"
for %%I in ("%SCRIPT_DIR%..") do set "PROJECT_DIR=%%~fI"

pushd "%PROJECT_DIR%" || exit /b 1

if not exist "logs" mkdir "logs"

start "" /B cmd /c "%SCRIPT_DIR%start-mt5.cmd"
start "" /B cmd /c "%SCRIPT_DIR%start-mt5-bridge.cmd"
start "" /B cmd /c "%SCRIPT_DIR%start-cloudflared.cmd"

netstat -ano | findstr /R /C:":5173 .*LISTENING" >nul 2>&1
if "%ERRORLEVEL%"=="0" (
  popd
  exit /b 0
)

set "NODE_EXE=C:\Program Files\nodejs\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"

echo [%DATE% %TIME%] Starting TradeView Vite server on http://localhost:5173>> "logs\server.log"
"%NODE_EXE%" "node_modules\vite\bin\vite.js" --host --port 5173 --strictPort>> "logs\server.log" 2>&1

popd
exit /b %ERRORLEVEL%
