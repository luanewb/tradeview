$ErrorActionPreference = 'Stop'

$ScriptDir = $PSScriptRoot
$ProjectRoot = Split-Path -Parent $ScriptDir
$LogsDir = Join-Path $ProjectRoot 'logs'
if (-not (Test-Path -LiteralPath $LogsDir)) {
    New-Item -ItemType Directory -Path $LogsDir -Force | Out-Null
}
$LogFile = Join-Path $LogsDir 'mt5-terminal.log'

function Write-Log {
    param([string]$Message)
    $ts = Get-Date -Format 'yyyy-MM-dd HH:mm:ss'
    $line = "[$ts] $Message"
    Add-Content -LiteralPath $LogFile -Value $line -Encoding UTF8
}

$Mt5Path = if ($env:MT5_TERMINAL_PATH -and $env:MT5_TERMINAL_PATH.Trim()) {
    $env:MT5_TERMINAL_PATH.Trim()
} else {
    'C:\Program Files\FTMO Global Markets MT5 Terminal\terminal64.exe'
}

if (-not (Test-Path -LiteralPath $Mt5Path)) {
    Write-Log "MT5 executable not found: $Mt5Path"
    exit 0
}

$running = @(Get-CimInstance Win32_Process -Filter "Name='terminal64.exe'" -ErrorAction SilentlyContinue |
    Where-Object { $_.ExecutablePath -and ($_.ExecutablePath -ieq $Mt5Path) })

if ($running.Count -gt 0) {
    $pids = ($running | Select-Object -ExpandProperty ProcessId) -join ', '
    Write-Log "FTMO MT5 already running (PID: $pids)"
    exit 0
}

try {
    $proc = Start-Process -FilePath $Mt5Path -WorkingDirectory (Split-Path -Parent $Mt5Path) -WindowStyle Minimized -PassThru
    Write-Log "Launched FTMO MT5 minimized (PID: $($proc.Id)) from $Mt5Path"
} catch {
    Write-Log "Failed to launch FTMO MT5: $($_.Exception.Message)"
    exit 0
}

Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;

public static class Mt5WindowHelper {
    [DllImport("user32.dll")]
    public static extern bool ShowWindow(IntPtr hWnd, int nCmdShow);

    [DllImport("user32.dll")]
    public static extern bool IsIconic(IntPtr hWnd);
}
"@ -ErrorAction Stop

$SW_MINIMIZE = 6
$hwnd = [IntPtr]::Zero
for ($i = 0; $i -lt 40; $i++) {
    Start-Sleep -Milliseconds 500
    try {
        $proc.Refresh()
        if ($proc.HasExited) {
            Write-Log "FTMO MT5 process exited early (PID: $($proc.Id), ExitCode: $($proc.ExitCode))"
            exit 0
        }
        if ($proc.MainWindowHandle -ne [IntPtr]::Zero) {
            $hwnd = $proc.MainWindowHandle
            break
        }
    } catch {
        break
    }
}

if ($hwnd -eq [IntPtr]::Zero) {
    Write-Log "Timed out waiting for FTMO MT5 main window handle (PID: $($proc.Id))"
    exit 0
}

$minimized = $false
for ($pass = 1; $pass -le 3; $pass++) {
    try {
        [void][Mt5WindowHelper]::ShowWindow($hwnd, $SW_MINIMIZE)
        Start-Sleep -Milliseconds 800
        $proc.Refresh()
        if ($proc.HasExited) {
            Write-Log "FTMO MT5 process exited during minimize pass $pass"
            exit 0
        }
        if ($proc.MainWindowHandle -ne [IntPtr]::Zero) {
            $hwnd = $proc.MainWindowHandle
        }
        if ([Mt5WindowHelper]::IsIconic($hwnd)) {
            $minimized = $true
            break
        }
    } catch {
        Write-Log "Error minimizing FTMO MT5 window on pass $pass`: $($_.Exception.Message)"
        break
    }
}

Write-Log "FTMO MT5 window minimize check (PID: $($proc.Id), hWnd: $hwnd, IsIconic: $minimized)"
exit 0
