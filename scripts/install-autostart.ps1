$ErrorActionPreference = 'Stop'

$ProjectRoot = Split-Path -Parent $PSScriptRoot
$CmdPath = Join-Path $PSScriptRoot 'start-tradeview.cmd'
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

$existing = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue
if (-not $existing) {
    Write-Host "Starting TradeView server silently on http://localhost:5173 ..."
    Start-Process -FilePath 'wscript.exe' -ArgumentList "`"$StartupVbs`""
    $ready = $false
    for ($i = 0; $i -lt 24; $i++) {
        Start-Sleep -Milliseconds 500
        try {
            $resp = Invoke-WebRequest -Uri 'http://localhost:5173' -UseBasicParsing -TimeoutSec 2
            if ($resp.StatusCode -eq 200) {
                $ready = $true
                break
            }
        } catch {
            # keep polling until ready or timeout
        }
    }
    if ($ready) {
        Write-Host "TradeView server is running at http://localhost:5173 (HTTP 200)."
    } else {
        Write-Warning "Auto-start installed, but http://localhost:5173 did not respond within 12 seconds. Check logs\server.log."
    }
} else {
    Write-Host "Port 5173 is already listening (PID: $(($existing | Select-Object -ExpandProperty OwningProcess -Unique) -join ', '))."
}
