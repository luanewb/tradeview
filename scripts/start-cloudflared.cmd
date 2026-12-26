@echo off
setlocal EnableExtensions

set "SCRIPT_DIR=%~dp0"
for %%I in ("%SCRIPT_DIR%..") do set "PROJECT_DIR=%%~fI"

pushd "%PROJECT_DIR%" || exit /b 1

if not exist "logs" mkdir "logs"

set "TOKEN_FILE=%SCRIPT_DIR%cloud-turnel.txt"
if not exist "%TOKEN_FILE%" (
  echo [%DATE% %TIME%] cloud-turnel.txt not found, skipping Cloudflare Tunnel startup.>> "logs\cloudflared.log"
  popd
  exit /b 0
)

set "CF_TOKEN="
set /p CF_TOKEN=<"%TOKEN_FILE%"
set "CF_TOKEN=%CF_TOKEN: =%"
if "%CF_TOKEN%"=="" (
  echo [%DATE% %TIME%] cloud-turnel.txt is empty, skipping Cloudflare Tunnel startup.>> "logs\cloudflared.log"
  popd
  exit /b 0
)

set "CLOUDFLARED_EXE=C:\Program Files (x86)\cloudflared\cloudflared.exe"
if not exist "%CLOUDFLARED_EXE%" set "CLOUDFLARED_EXE=C:\Program Files\cloudflared\cloudflared.exe"
if not exist "%CLOUDFLARED_EXE%" set "CLOUDFLARED_EXE=cloudflared"

powershell -NoProfile -Command "$tok = [IO.File]::ReadAllText('%TOKEN_FILE%').Trim(); if (-not $tok) { exit 0 }; $found = Get-CimInstance Win32_Process -Filter \"Name='cloudflared.exe'\" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($tok) }; if ($found) { exit 10 } else { exit 0 }" >nul 2>&1
if "%ERRORLEVEL%"=="10" (
  popd
  exit /b 0
)

echo [%DATE% %TIME%] Starting TradeView Cloudflare Tunnel...>> "logs\cloudflared.log"
"%CLOUDFLARED_EXE%" tunnel run --token "%CF_TOKEN%" >> "logs\cloudflared.log" 2>&1

popd
exit /b %ERRORLEVEL%
