param(
    [switch]$SkipBuild,
    [switch]$NoZip,
    [string]$OutputDir
)

$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $PSScriptRoot
if (-not $OutputDir) {
    $OutputDir = $ProjectRoot
}

$PkgPath = Join-Path $ProjectRoot 'package.json'
if (-not (Test-Path -LiteralPath $PkgPath)) {
    throw "package.json not found at $PkgPath"
}
$Pkg = Get-Content -LiteralPath $PkgPath -Raw | ConvertFrom-Json
$Version = [string]$Pkg.version
if (-not $Version) {
    throw "Could not determine version from package.json"
}

Write-Host "=== Packaging TradeView Portable v$Version ==="

if (-not $SkipBuild) {
    Write-Host "[1/5] Building frontend (npm run build)..."
    Push-Location $ProjectRoot
    try {
        npm run build
        if ($LASTEXITCODE -ne 0) {
            throw "npm run build failed with exit code $LASTEXITCODE"
        }
    } finally {
        Pop-Location
    }
} else {
    Write-Host "[1/5] Skipping frontend build (-SkipBuild)."
}

$DistIndex = Join-Path $ProjectRoot 'dist\index.html'
if (-not (Test-Path -LiteralPath $DistIndex)) {
    throw "Missing build output: $DistIndex. Run without -SkipBuild first."
}

$NodeExe = $null
$NodeCmd = Get-Command node -ErrorAction SilentlyContinue
if ($NodeCmd -and (Test-Path -LiteralPath $NodeCmd.Source)) {
    $NodeExe = $NodeCmd.Source
} elseif (Test-Path -LiteralPath 'C:\Program Files\nodejs\node.exe') {
    $NodeExe = 'C:\Program Files\nodejs\node.exe'
} else {
    throw "Could not locate node.exe to bundle into runtime\node.exe."
}

$PackageName = "TradeView-Portable-v$Version"
$StagingBase = Join-Path $ProjectRoot 'dist-portable'
$StageDir = Join-Path $StagingBase $PackageName
$ZipPath = Join-Path $OutputDir "$PackageName.zip"

Write-Host "[2/5] Preparing clean staging folder: $StageDir"
if (Test-Path -LiteralPath $StageDir) {
    Remove-Item -LiteralPath $StageDir -Recurse -Force
}
New-Item -ItemType Directory -Path $StageDir -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $StageDir 'runtime') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $StageDir 'server') -Force | Out-Null
New-Item -ItemType Directory -Path (Join-Path $StageDir 'scripts') -Force | Out-Null

Write-Host "[3/5] Copying runtime, dist, and server files (excluding data/logs/env/tokens/MT5)..."
Copy-Item -LiteralPath $NodeExe -Destination (Join-Path $StageDir 'runtime\node.exe') -Force
Copy-Item -LiteralPath (Join-Path $ProjectRoot 'dist') -Destination (Join-Path $StageDir 'dist') -Recurse -Force

$ServerFiles = @('standalone.mjs', 'accountPlugin.mjs', 'binanceTradePlugin.mjs', 'snapshotPlugin.mjs', 'priceCachePlugin.mjs')
foreach ($sf in $ServerFiles) {
    $src = Join-Path $ProjectRoot "server\$sf"
    if (-not (Test-Path -LiteralPath $src)) {
        throw "Missing required server file: $src"
    }
    Copy-Item -LiteralPath $src -Destination (Join-Path $StageDir "server\$sf") -Force
}

$MinimalPkg = [ordered]@{
    name    = 'tradeview-portable'
    version = $Version
    private = $true
    type    = 'module'
} | ConvertTo-Json -Depth 2

$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
$Utf8Bom = New-Object System.Text.UTF8Encoding($true)
$Ascii = [System.Text.Encoding]::ASCII

function Write-TextFile {
    param(
        [string]$Path,
        [string]$Content,
        [System.Text.Encoding]$Encoding
    )
    [System.IO.File]::WriteAllText($Path, $Content, $Encoding)
}

Write-TextFile -Path (Join-Path $StageDir 'package.json') -Content $MinimalPkg -Encoding $Utf8NoBom

Write-Host "[4/5] Generating launchers, Cloudflare Tunnel helper, and Vietnamese guide..."

# scripts\start-cloudflared.cmd
$StartCloudflaredCmd = @'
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
if not exist "%CLOUDFLARED_EXE%" (
  where cloudflared >nul 2>&1
  if "%ERRORLEVEL%"=="0" (
    set "CLOUDFLARED_EXE=cloudflared"
  ) else (
    echo [%DATE% %TIME%] cloudflared.exe not found. Run Setup-Cloudflare-Tunnel.bat to install it.>> "logs\cloudflared.log"
    popd
    exit /b 1
  )
)

powershell -NoProfile -Command "$tok = [IO.File]::ReadAllText('%TOKEN_FILE%').Trim(); if (-not $tok) { exit 0 }; $found = Get-CimInstance Win32_Process -Filter \"Name='cloudflared.exe'\" -ErrorAction SilentlyContinue | Where-Object { $_.CommandLine -and $_.CommandLine.Contains($tok) }; if ($found) { exit 10 } else { exit 0 }" >nul 2>&1
if "%ERRORLEVEL%"=="10" (
  popd
  exit /b 0
)

echo [%DATE% %TIME%] Starting TradeView Cloudflare Tunnel...>> "logs\cloudflared.log"
"%CLOUDFLARED_EXE%" tunnel run --token "%CF_TOKEN%" >> "logs\cloudflared.log" 2>&1

popd
exit /b %ERRORLEVEL%
'@
Write-TextFile -Path (Join-Path $StageDir 'scripts\start-cloudflared.cmd') -Content $StartCloudflaredCmd -Encoding $Ascii

# scripts\start-tradeview.cmd (NO MT5 Bridge)
$StartTradeViewCmd = @'
@echo off
setlocal EnableExtensions

set "SCRIPT_DIR=%~dp0"
for %%I in ("%SCRIPT_DIR%..") do set "PROJECT_DIR=%%~fI"

pushd "%PROJECT_DIR%" || exit /b 1

if not exist "logs" mkdir "logs"
if not exist "data" mkdir "data"

if exist "%SCRIPT_DIR%cloud-turnel.txt" (
  start "" /B cmd /c "%SCRIPT_DIR%start-cloudflared.cmd"
)

netstat -ano | findstr /R /C:":5173 .*LISTENING" >nul 2>&1
if "%ERRORLEVEL%"=="0" (
  popd
  exit /b 0
)

set "NODE_EXE=%PROJECT_DIR%\runtime\node.exe"
if not exist "%NODE_EXE%" set "NODE_EXE=node"

echo [%DATE% %TIME%] Starting TradeView Standalone server on http://localhost:5173>> "logs\server.log"
"%NODE_EXE%" "server\standalone.mjs" >> "logs\server.log" 2>&1

popd
exit /b %ERRORLEVEL%
'@
Write-TextFile -Path (Join-Path $StageDir 'scripts\start-tradeview.cmd') -Content $StartTradeViewCmd -Encoding $Ascii

# scripts\start-tradeview.vbs
$StartTradeViewVbs = @'
Option Explicit
Dim Fso, ScriptDir, CmdPath, WshShell
Set Fso = CreateObject("Scripting.FileSystemObject")
ScriptDir = Fso.GetParentFolderName(WScript.ScriptFullName)
CmdPath = Fso.BuildPath(ScriptDir, "start-tradeview.cmd")
Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = Fso.GetParentFolderName(ScriptDir)
WshShell.Run """" & CmdPath & """", 0, False
'@
Write-TextFile -Path (Join-Path $StageDir 'scripts\start-tradeview.vbs') -Content $StartTradeViewVbs -Encoding $Ascii

# scripts\install-autostart.ps1
$InstallAutoStartPs1 = @'
$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$CmdPath = Join-Path $PSScriptRoot 'start-tradeview.cmd'
$TokenFile = Join-Path $PSScriptRoot 'cloud-turnel.txt'
$StartupDir = [Environment]::GetFolderPath('Startup')
$StartupVbs = Join-Path $StartupDir 'TradeView_AutoStart.vbs'

if (-not (Test-Path -LiteralPath $CmdPath)) {
    throw "Missing launcher script: $CmdPath"
}

$VbsContent = @"
Option Explicit
Dim WshShell
Set WshShell = CreateObject("WScript.Shell")
WshShell.CurrentDirectory = "$ProjectRoot"
WshShell.Run """$CmdPath""", 0, False
"@

Set-Content -LiteralPath $StartupVbs -Value $VbsContent -Encoding ASCII
Write-Host "Installed auto-start script: $StartupVbs"

function Get-TradeViewTunnelProcs {
    param([string]$Token)
    if (-not $Token) { return @() }
    return @(Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -and $_.CommandLine.Contains($Token) })
}

$existing = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue

$hasToken = $false
$token = ''
if (Test-Path -LiteralPath $TokenFile) {
    $token = (Get-Content -LiteralPath $TokenFile -Raw).Trim()
    if ($token) { $hasToken = $true }
}

$cfProcs = @()
if ($hasToken) {
    $cfProcs = @(Get-TradeViewTunnelProcs -Token $token)
}
$tunnelNeeded = $hasToken -and ($cfProcs.Count -eq 0)

if ((-not $existing) -or $tunnelNeeded) {
    if (-not $existing) {
        Write-Host "Starting TradeView server silently on http://localhost:5173 ..."
    }
    if ($tunnelNeeded) {
        Write-Host "Starting TradeView Cloudflare Tunnel silently ..."
    }
    $launched = $false
    try {
        $cimRes = Invoke-CimMethod -ClassName Win32_Process -MethodName Create -Arguments @{
            CommandLine = "wscript.exe `"$StartupVbs`""
        }
        if ($cimRes -and $cimRes.ReturnValue -eq 0) {
            $launched = $true
        }
    } catch {
        $launched = $false
    }
    if (-not $launched) {
        Start-Process -FilePath 'wscript.exe' -ArgumentList "`"$StartupVbs`""
    }

    if (-not $existing) {
        $ready = $false
        for ($i = 0; $i -lt 30; $i++) {
            Start-Sleep -Milliseconds 500
            try {
                $resp = Invoke-WebRequest -Uri 'http://localhost:5173' -UseBasicParsing -TimeoutSec 2
                if ($resp.StatusCode -eq 200) {
                    $ready = $true
                    break
                }
            } catch {
                # wait until ready
            }
        }
        if ($ready) {
            Write-Host "Local URL: http://localhost:5173 (HTTP 200 - running)"
        } else {
            Write-Warning "Auto-start installed, but http://localhost:5173 did not respond within 15 seconds. Check logs\server.log."
        }
    } else {
        Write-Host "Local URL: http://localhost:5173 (already listening, PID: $(($existing | Select-Object -ExpandProperty OwningProcess -Unique) -join ', '))"
    }

    if ($tunnelNeeded) {
        for ($i = 0; $i -lt 16; $i++) {
            Start-Sleep -Milliseconds 500
            $cfProcs = @(Get-TradeViewTunnelProcs -Token $token)
            if ($cfProcs.Count -gt 0) { break }
        }
    }
} else {
    Write-Host "Local URL: http://localhost:5173 (already listening, PID: $(($existing | Select-Object -ExpandProperty OwningProcess -Unique) -join ', '))"
}

if ($hasToken) {
    if ($cfProcs.Count -gt 0) {
        $cfPids = ($cfProcs | Select-Object -ExpandProperty ProcessId) -join ', '
        Write-Host "Cloudflare Tunnel: running (PID: $cfPids)"
        Write-Host "Check your configured Public Hostname in Cloudflare Zero Trust."
    } else {
        Write-Warning "Cloudflare Tunnel did not start yet. Run Setup-Cloudflare-Tunnel.bat or check logs\cloudflared.log."
    }
} else {
    Write-Host "Cloudflare Tunnel: skipped (run Setup-Cloudflare-Tunnel.bat if you want remote access)."
}
'@
Write-TextFile -Path (Join-Path $StageDir 'scripts\install-autostart.ps1') -Content $InstallAutoStartPs1 -Encoding $Utf8NoBom

# scripts\uninstall-autostart.ps1
$UninstallAutoStartPs1 = @'
$ErrorActionPreference = 'Stop'

$StartupDir = [Environment]::GetFolderPath('Startup')
$StartupVbs = Join-Path $StartupDir 'TradeView_AutoStart.vbs'

if (Test-Path -LiteralPath $StartupVbs) {
    Remove-Item -LiteralPath $StartupVbs -Force
    Write-Host "Removed auto-start script: $StartupVbs"
} else {
    Write-Host "Auto-start script not found: $StartupVbs"
}

$listeners = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue
if ($listeners) {
    $pids = $listeners | Select-Object -ExpandProperty OwningProcess -Unique
    foreach ($procId in $pids) {
        Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
        Write-Host "Stopped TradeView server (PID: $procId)"
    }
} else {
    Write-Host "No process is currently listening on port 5173."
}

$TokenFile = Join-Path $PSScriptRoot 'cloud-turnel.txt'
if (Test-Path -LiteralPath $TokenFile) {
    $token = (Get-Content -LiteralPath $TokenFile -Raw).Trim()
    if ($token) {
        $cfProcs = Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" -ErrorAction SilentlyContinue |
            Where-Object { $_.CommandLine -and $_.CommandLine.Contains($token) }
        foreach ($proc in $cfProcs) {
            Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
            Write-Host "Stopped TradeView Cloudflare Tunnel process (PID: $($proc.ProcessId))"
        }
    }
}
'@
Write-TextFile -Path (Join-Path $StageDir 'scripts\uninstall-autostart.ps1') -Content $UninstallAutoStartPs1 -Encoding $Utf8NoBom

# scripts\stop-tradeview.ps1
$StopTradeViewPs1 = @'
$ErrorActionPreference = 'Stop'

$listeners = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue
if ($listeners) {
    $pids = $listeners | Select-Object -ExpandProperty OwningProcess -Unique
    foreach ($procId in $pids) {
        Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
        Write-Host "Stopped TradeView server (PID: $procId)"
    }
} else {
    Write-Host "No process is currently listening on port 5173."
}

$TokenFile = Join-Path $PSScriptRoot 'cloud-turnel.txt'
if (Test-Path -LiteralPath $TokenFile) {
    $token = (Get-Content -LiteralPath $TokenFile -Raw).Trim()
    if ($token) {
        $cfProcs = Get-CimInstance Win32_Process -Filter "Name='cloudflared.exe'" -ErrorAction SilentlyContinue |
            Where-Object { $_.CommandLine -and $_.CommandLine.Contains($token) }
        foreach ($proc in $cfProcs) {
            Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
            Write-Host "Stopped Cloudflare Tunnel (PID: $($proc.ProcessId))"
        }
    }
}
'@
Write-TextFile -Path (Join-Path $StageDir 'scripts\stop-tradeview.ps1') -Content $StopTradeViewPs1 -Encoding $Utf8NoBom

# scripts\setup-cloudflare-tunnel.ps1
$SetupCloudflarePs1 = @'
$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$TokenFile = Join-Path $PSScriptRoot 'cloud-turnel.txt'

Write-Host "======================================================"
Write-Host "  TradeView - Cloudflare Tunnel Setup Helper"
Write-Host "======================================================"
Write-Host ""

$cfExe = $null
$paths = @(
    'C:\Program Files (x86)\cloudflared\cloudflared.exe',
    'C:\Program Files\cloudflared\cloudflared.exe'
)
foreach ($p in $paths) {
    if (Test-Path -LiteralPath $p) {
        $cfExe = $p
        break
    }
}
if (-not $cfExe) {
    $cmd = Get-Command cloudflared -ErrorAction SilentlyContinue
    if ($cmd) { $cfExe = $cmd.Source }
}

if ($cfExe) {
    Write-Host "[OK] Found cloudflared: $cfExe"
} else {
    Write-Host "[!] cloudflared is not installed on this PC."
    $wg = Get-Command winget -ErrorAction SilentlyContinue
    if ($wg) {
        $ans = Read-Host "Install cloudflared now using winget? (Y/N)"
        if ($ans -match '^(y|Y)') {
            winget install --id Cloudflare.cloudflared -e --accept-package-agreements --accept-source-agreements
            if ($LASTEXITCODE -ne 0) {
                Write-Warning "winget install did not complete cleanly. Download manually from:"
                Write-Host "https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/"
            }
        } else {
            Write-Host "Download manually from: https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/"
        }
    } else {
        Write-Host "winget not found. Download cloudflared manually from:"
        Write-Host "https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/"
    }
}

Write-Host ""
Write-Host "Paste your NEW Cloudflare Tunnel Token (starts with eyJ...)."
Write-Host "Tip: Create a separate Tunnel for this PC - do NOT reuse another PC token."
$raw = Read-Host "Tunnel Token (leave blank to cancel)"
$tok = ($raw -replace '[\s"'']', '').Trim()

if (-not $tok) {
    Write-Host "Cancelled. No changes made."
    exit 0
}

[System.IO.File]::WriteAllText($TokenFile, $tok, [System.Text.Encoding]::ASCII)
Write-Host "[OK] Saved token to: $TokenFile"

$startNow = Read-Host "Start / restart TradeView and connect Tunnel now? (Y/N)"
if ($startNow -match '^(y|Y)') {
    $listeners = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue
    if ($listeners) {
        $pids = $listeners | Select-Object -ExpandProperty OwningProcess -Unique
        foreach ($procId in $pids) {
            Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
        }
    }
    $vbs = Join-Path $PSScriptRoot 'start-tradeview.vbs'
    Start-Process -FilePath 'wscript.exe' -ArgumentList "`"$vbs`"" -WorkingDirectory $ProjectRoot
    Start-Sleep -Seconds 3
    Write-Host "[OK] TradeView launched. Check logs\cloudflared.log if tunnel does not appear online in 15s."
}
'@
Write-TextFile -Path (Join-Path $StageDir 'scripts\setup-cloudflare-tunnel.ps1') -Content $SetupCloudflarePs1 -Encoding $Utf8NoBom

# Start-TradeView.bat
$StartBat = @'
@echo off
setlocal
title TradeView Portable Launcher
echo Starting TradeView server in the background...
wscript.exe "%~dp0scripts\start-tradeview.vbs"

powershell -NoProfile -Command "$ready = $false; for ($i = 0; $i -lt 30; $i++) { Start-Sleep -Milliseconds 500; try { $r = Invoke-WebRequest -Uri 'http://localhost:5173' -UseBasicParsing -TimeoutSec 2; if ($r.StatusCode -eq 200) { $ready = $true; break } } catch {} }; if ($ready) { Write-Host 'TradeView is running at http://localhost:5173'; exit 0 } else { Write-Host 'Server did not respond within 15 seconds. Check logs\server.log'; exit 1 }"
if "%ERRORLEVEL%"=="0" (
  start "" "http://localhost:5173"
  timeout /t 2 >nul
) else (
  pause
)
exit /b %ERRORLEVEL%
'@
Write-TextFile -Path (Join-Path $StageDir 'Start-TradeView.bat') -Content $StartBat -Encoding $Ascii

# Stop-TradeView.bat
$StopBat = @'
@echo off
setlocal
title Stop TradeView
echo Stopping TradeView server and Cloudflare Tunnel...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\stop-tradeview.ps1"
set "EXIT_CODE=%ERRORLEVEL%"
echo.
pause
exit /b %EXIT_CODE%
'@
Write-TextFile -Path (Join-Path $StageDir 'Stop-TradeView.bat') -Content $StopBat -Encoding $Ascii

# Enable-AutoStart.bat
$EnableAutoStartBat = @'
@echo off
setlocal
title Enable TradeView Auto-Start
echo Installing TradeView Windows auto-start (Standalone + optional Cloudflare Tunnel)...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\install-autostart.ps1"
set "EXIT_CODE=%ERRORLEVEL%"
echo.
if "%EXIT_CODE%"=="0" (
  echo Done! TradeView will now start silently every time Windows boots.
) else (
  echo Failed with error code %EXIT_CODE%. Check logs\server.log and logs\cloudflared.log.
)
echo.
pause
exit /b %EXIT_CODE%
'@
Write-TextFile -Path (Join-Path $StageDir 'Enable-AutoStart.bat') -Content $EnableAutoStartBat -Encoding $Ascii

# Disable-AutoStart.bat
$DisableAutoStartBat = @'
@echo off
setlocal
title Disable TradeView Auto-Start
echo Removing TradeView Windows auto-start and stopping running processes...
echo.
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\uninstall-autostart.ps1"
set "EXIT_CODE=%ERRORLEVEL%"
echo.
if "%EXIT_CODE%"=="0" (
  echo Done! Auto-start removed.
) else (
  echo Failed with error code %EXIT_CODE%.
)
echo.
pause
exit /b %EXIT_CODE%
'@
Write-TextFile -Path (Join-Path $StageDir 'Disable-AutoStart.bat') -Content $DisableAutoStartBat -Encoding $Ascii

# Setup-Cloudflare-Tunnel.bat
$SetupCloudflareBat = @'
@echo off
setlocal
title Setup Cloudflare Tunnel for TradeView
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\setup-cloudflare-tunnel.ps1"
set "EXIT_CODE=%ERRORLEVEL%"
echo.
pause
exit /b %EXIT_CODE%
'@
Write-TextFile -Path (Join-Path $StageDir 'Setup-Cloudflare-Tunnel.bat') -Content $SetupCloudflareBat -Encoding $Ascii

# HUONG-DAN-CAI-DAT.txt (UTF-8 with BOM for Windows Notepad)
$GuideText = @"
======================================================================
  HƯỚNG DẪN CÀI ĐẶT & SỬ DỤNG TRADEVIEW PORTABLE v$Version
======================================================================

Bản đóng gói này đã tích hợp sẵn Node.js portable (runtime\node.exe),
KHÔNG cần cài Node.js, KHÔNG cần npm install, KHÔNG cần Python/MT5.


1. CÀI ĐẶT VÀ CHẠY LẦN ĐẦU
----------------------------------------------------------------------
- Giải nén toàn bộ thư mục này ra một vị trí cố định (ví dụ: C:\TradeView\).
- Double-click file: Start-TradeView.bat
- Chờ vài giây, trình duyệt sẽ tự mở địa chỉ: http://localhost:5173
- Nếu Windows Firewall hỏi quyền mạng, bấm Allow (nếu chỉ dùng trên PC này
  thì không cần mở ra mạng LAN).


2. TẠO TÀI KHOẢN ADMIN ĐẦU TIÊN
----------------------------------------------------------------------
- Mở http://localhost:5173 trên chính PC này (localhost).
- Chọn đăng ký (Register / Create Account) và tạo tài khoản đầu tiên.
- Tài khoản đăng ký ĐẦU TIÊN trên máy mới sẽ TỰ ĐỘNG LÀ ADMIN và được
  cấp quyền cấu hình, giao dịch qua Binance API.
- Lưu ý bảo mật: Chức năng đăng ký tài khoản mới chỉ hoạt động từ
  localhost (đã khóa tự động đối với truy cập từ xa qua Cloudflare Tunnel).


3. KẾT NỐI API BINANCE RIÊNG CHO PC MỚI
----------------------------------------------------------------------
- Đăng nhập Binance -> API Management -> Create API (chọn System generated).
- Đặt tên dễ nhớ (ví dụ: TradeView-PC2).
- Quyền khuyến nghị:
  + Bật "Enable Futures" (nếu trade Futures) và/hoặc "Enable Spot & Margin Trading".
  + TUYỆT ĐỐI KHÔNG bật "Enable Withdrawals" (rút tiền).
  + Khuyến nghị chọn "Restrict access to trusted IPs only" và điền IP mạng
    của PC mới.
- Quay lại TradeView (đã đăng nhập tài khoản Admin đầu tiên):
  + Vào phần cài đặt Binance API.
  + Chọn chế độ Testnet (thử nghiệm) hoặc Mainnet (tiền thật).
  + Dán API Key & API Secret mới -> Lưu -> bấm Test Connection để kiểm tra.


4. CÁC FILE ĐIỀU KHIỂN NHANH
----------------------------------------------------------------------
- Start-TradeView.bat       : Khởi động server ngầm và tự mở trình duyệt.
- Stop-TradeView.bat        : Dừng server TradeView và Cloudflare Tunnel.
- Enable-AutoStart.bat      : Bật tự chạy ngầm mỗi khi mở Windows.
- Disable-AutoStart.bat     : Tắt tự chạy ngầm và dừng các tiến trình đang chạy.
- Setup-Cloudflare-Tunnel.bat : Cài cloudflared & nhập Tunnel Token (tùy chọn).


5. CÀI ĐẶT CLOUDFLARE TUNNEL (TÙY CHỌN — ĐỂ TRUY CẬP TỪ ĐIỆN THOẠI / TỪ XA)
----------------------------------------------------------------------
Nếu chỉ dùng trên PC này thì BỎ QUA bước này. TradeView vẫn chạy bình thường
tại http://localhost:5173.

Nếu muốn truy cập từ xa qua tên miền riêng (HTTPS):
- Bước 1: Đăng nhập Cloudflare Zero Trust: https://one.dash.cloudflare.com
- Bước 2: Vào Networks -> Tunnels -> Create a tunnel -> chọn "Cloudflared".
          Đặt tên tunnel MỚI cho PC này (ví dụ: tradeview-pc2).
          (QUAN TRỌNG: Không dùng chung Token với máy cũ để tránh xung đột!)
- Bước 3: Ở bước cài đặt connector, chọn Windows và copy Tunnel Token
          (chuỗi dài bắt đầu bằng eyJ...).
- Bước 4: Vào tab "Public Hostname" -> Add a public hostname:
          + Subdomain: đặt tên riêng cho PC mới (ví dụ: tradeview2)
          + Domain: chọn tên miền của bạn trên Cloudflare
          + Service Type: HTTP
          + URL: localhost:5173
          -> Save hostname.
- Bước 5: Double-click file Setup-Cloudflare-Tunnel.bat trong thư mục TradeView:
          + Nếu máy chưa có cloudflared, script sẽ hỗ trợ cài qua winget
            (hoặc tải thủ công tại:
            https://developers.cloudflare.com/cloudflare-one/connections/connect-networks/downloads/ )
          + Dán Tunnel Token vừa copy -> lưu vào scripts\cloud-turnel.txt.
          + Chọn Y để khởi động/kết nối lại TradeView.
- Bước 6: Kiểm tra log kết nối tại logs\cloudflared.log nếu chưa thấy Online.
- Chạy Enable-AutoStart.bat nếu muốn cả TradeView và Tunnel tự chạy khi bật máy.


6. DỮ LIỆU, NHẬT KÝ & SAO LƯU
----------------------------------------------------------------------
- Toàn bộ tài khoản người dùng, layout đã lưu và Binance API nằm tại: data\
  (Tuyệt đối giữ bí mật thư mục data\ vì có chứa cấu hình API của bạn.)
- Nhật ký chạy server & tunnel nằm tại: logs\server.log và logs\cloudflared.log
- Khi muốn sao lưu hoặc chuyển sang PC khác, hãy tắt app rồi copy thư mục data\.

======================================================================
"@
Write-TextFile -Path (Join-Path $StageDir 'HUONG-DAN-CAI-DAT.txt') -Content $GuideText -Encoding $Utf8Bom

if (-not $NoZip) {
    Write-Host "[5/5] Creating zip archive: $ZipPath"
    if (Test-Path -LiteralPath $ZipPath) {
        Remove-Item -LiteralPath $ZipPath -Force
    }
    Compress-Archive -Path $StageDir -DestinationPath $ZipPath -CompressionLevel Optimal -Force
    Remove-Item -LiteralPath $StagingBase -Recurse -Force
    $ZipInfo = Get-Item -LiteralPath $ZipPath
    $SizeMB = [math]::Round($ZipInfo.Length / 1MB, 2)
    Write-Host "=== Done! Created: $ZipPath ($SizeMB MB) ==="
} else {
    Write-Host "[5/5] Skipping zip creation (-NoZip). Staged folder: $StageDir"
}
