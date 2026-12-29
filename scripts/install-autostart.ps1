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

$Mt5Path = 'C:\Program Files\FTMO Global Markets MT5 Terminal\terminal64.exe'

function Get-FtmoMt5Procs {
    param([string]$Path)
    if (-not $Path) { return @() }
    return @(Get-CimInstance Win32_Process -Filter "Name='terminal64.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.ExecutablePath -and ($_.ExecutablePath -ieq $Path) })
}

$existing = Get-NetTCPConnection -LocalPort 5173 -State Listen -ErrorAction SilentlyContinue
$bridgeExisting = Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue
$bridgeNeeded = -not $bridgeExisting

$mt5Exists = Test-Path -LiteralPath $Mt5Path
$mt5Procs = if ($mt5Exists) { @(Get-FtmoMt5Procs -Path $Mt5Path) } else { @() }
$mt5Needed = $mt5Exists -and ($mt5Procs.Count -eq 0)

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

if ((-not $existing) -or $bridgeNeeded -or $mt5Needed -or $tunnelNeeded) {
    if ($mt5Needed) {
        Write-Host "Starting FTMO Global Markets MT5 Terminal (minimized) ..."
    }
    if ($bridgeNeeded) {
        Write-Host "Starting TradeView MT5 Bridge silently on http://127.0.0.1:8765 ..."
    }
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
            Write-Host "Local URL: http://localhost:5173 (HTTP 200 - running)"
        } else {
            Write-Warning "Auto-start installed, but http://localhost:5173 did not respond within 12 seconds. Check logs\server.log."
        }
    } else {
        Write-Host "Local URL: http://localhost:5173 (already listening, PID: $(($existing | Select-Object -ExpandProperty OwningProcess -Unique) -join ', '))"
    }

    if ($bridgeNeeded) {
        for ($i = 0; $i -lt 16; $i++) {
            Start-Sleep -Milliseconds 500
            $bridgeExisting = Get-NetTCPConnection -LocalPort 8765 -State Listen -ErrorAction SilentlyContinue
            if ($bridgeExisting) { break }
        }
    }

    if ($mt5Needed) {
        for ($i = 0; $i -lt 20; $i++) {
            Start-Sleep -Milliseconds 500
            $mt5Procs = @(Get-FtmoMt5Procs -Path $Mt5Path)
            if ($mt5Procs.Count -gt 0) { break }
        }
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

if ($mt5Exists) {
    if ($mt5Procs.Count -gt 0) {
        $mt5Pids = ($mt5Procs | Select-Object -ExpandProperty ProcessId) -join ', '
        Write-Host "MT5 FTMO: running (PID: $mt5Pids)"
    } else {
        Write-Warning "MT5 FTMO did not start yet. Check logs\mt5-terminal.log."
    }
} else {
    Write-Warning "MT5 FTMO not found at: $Mt5Path"
}

if ($bridgeExisting) {
    $bridgePids = ($bridgeExisting | Select-Object -ExpandProperty OwningProcess -Unique) -join ', '
    Write-Host "MT5 Bridge: running on http://127.0.0.1:8765 (PID: $bridgePids)"
} else {
    Write-Warning "MT5 Bridge did not start yet. Check logs\mt5-bridge.log."
}

if ($hasToken) {
    if ($cfProcs.Count -gt 0) {
        $cfPids = ($cfProcs | Select-Object -ExpandProperty ProcessId) -join ', '
        Write-Host "Cloudflare Tunnel: running (PID: $cfPids)"
        Write-Host "Remote URL: https://tradeview.appvideodub.com"
    } else {
        Write-Warning "Cloudflare Tunnel did not start yet. Check logs\cloudflared.log."
    }
} else {
    Write-Host "Cloudflare Tunnel: skipped (scripts\cloud-turnel.txt not found or empty)."
}
