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
        Write-Host "Stopped process listening on port 5173 (PID: $procId)"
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
