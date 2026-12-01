<#
Starts the whole SIQAYA system with one command:
  1. Docker Desktop (if it is not running yet)
  2. the device Wi-Fi hotspot (SIQAYA-Link) together with its keep-alive watcher, in its own minimized window
  3. broker, Redis, API, ingest worker and web workspace
  4. opens the workspace in the browser

Run it from any PowerShell window:
    powershell -NoProfile -ExecutionPolicy Bypass -File "C:\Users\abood\OneDrive\Desktop\SIQAYA\scripts\start-siqaya.ps1"

Safe to run again: anything already running is left alone.
    -NoBrowser   do not open the browser
    -NoHotspot   skip the hotspot (use this when the ESP32 joins your normal Wi-Fi)
    -DryRun      show what would be done without starting anything
#>
param([switch]$NoBrowser, [switch]$NoHotspot, [switch]$DryRun)

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$scripts = Join-Path $root 'scripts'
$python = Join-Path $root '.venv\Scripts\python.exe'
$web = 'http://localhost:3100'

function Step($text) { Write-Host ''; Write-Host "== $text" -ForegroundColor Green }
function Info($text) { Write-Host "   $text" }
function Test-Port($port) { [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }
function Test-Docker { $null = docker info --format '{{.ServerVersion}}' 2>$null; $LASTEXITCODE -eq 0 }

# ---------- 1. Docker ----------
Step '1/4  Docker Desktop'
if (Test-Docker) {
    Info 'already running'
} elseif ($DryRun) {
    Info 'would start Docker Desktop and wait for it'
} else {
    $candidates = @(
        "$env:LOCALAPPDATA\Programs\DockerDesktop\Docker Desktop.exe",
        "$env:ProgramFiles\Docker\Docker\Docker Desktop.exe",
        "$env:LOCALAPPDATA\Docker\Docker Desktop.exe"
    )
    $exe = $candidates | Where-Object { Test-Path $_ } | Select-Object -First 1
    if (-not $exe) { throw 'Docker Desktop was not found. Start it by hand, then run this command again.' }
    Info 'starting Docker Desktop (this can take a minute or two)...'
    Start-Process $exe
    $deadline = (Get-Date).AddMinutes(4)
    while (-not (Test-Docker)) {
        if ((Get-Date) -gt $deadline) { throw 'Docker did not become ready within 4 minutes.' }
        Start-Sleep -Seconds 5
    }
    Info 'Docker is ready'
}

# ---------- 2. hotspot + watcher ----------
Step '2/4  Device hotspot and watcher'
$hotspot = Join-Path $scripts 'siqaya-hotspot.ps1'
if ($NoHotspot) {
    Info 'skipped (-NoHotspot)'
} else {
    $watching = Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" -ErrorAction SilentlyContinue |
        Where-Object { $_.CommandLine -match 'siqaya-hotspot\.ps1' -and $_.CommandLine -match '\bwatch\b' }
    if ($watching) {
        Info 'the hotspot watcher is already running'
    } elseif ($DryRun) {
        Info 'would open a minimized window running: siqaya-hotspot.ps1 watch (it starts the hotspot and restarts it whenever Windows turns it off)'
    } else {
        Start-Process powershell -WindowStyle Minimized -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$hotspot`"", 'watch'
        Info 'hotspot watcher started in a minimized window (close that window to stop it)'
        Start-Sleep -Seconds 6
    }
}

# ---------- 3. the system ----------
Step '3/4  Broker, Redis, API, worker and web workspace'
$local = Join-Path $scripts 'siqaya-local.ps1'
if ($DryRun) {
    Info 'would run: siqaya-local.ps1 start'
} else {
    Start-Process powershell -Wait -NoNewWindow -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', "`"$local`"", 'start'
    $deadline = (Get-Date).AddSeconds(90)
    while (-not ((Test-Port 3100) -and (Test-Port 8000))) {
        if ((Get-Date) -gt $deadline) { throw 'The web workspace or the API did not come up. Check infrastructure\local\logs\.' }
        Start-Sleep -Seconds 3
    }
}

# ---------- 4. check and open ----------
Step '4/4  Check'
if ($DryRun) {
    Info 'would wait for the workspace and open it in the browser'
    return
}
$rows = @(
    [pscustomobject]@{ Part = 'Web workspace (3100)'; Up = (Test-Port 3100) },
    [pscustomobject]@{ Part = 'API (8000)'; Up = (Test-Port 8000) },
    [pscustomobject]@{ Part = 'Broker (8883)'; Up = (Test-Port 8883) },
    [pscustomobject]@{ Part = 'Redis (6379)'; Up = (Test-Port 6379) }
)
$rows | Format-Table -AutoSize | Out-String | Write-Host

# is the device reporting? (read-only look at the newest stored reading; never allowed to stop the start-up)
if (Test-Path $python) {
    try {
        $code = "import sqlite3,datetime;c=sqlite3.connect('file:$($root -replace '\','/')/siqaya-prod.db?mode=ro',uri=True);r=c.execute('select max(received_at) from readings').fetchone()[0];n=datetime.datetime.now(datetime.timezone.utc).replace(tzinfo=None);print(int((n-datetime.datetime.fromisoformat(r)).total_seconds()) if r else -1)"
        $previous = $ErrorActionPreference; $ErrorActionPreference = 'Continue'
        $age = [int]((& $python -W ignore -c $code 2>$null) | Select-Object -Last 1)
        $ErrorActionPreference = $previous
        if ($age -ge 0 -and $age -lt 120) { Write-Host "   Device: reporting (last reading $age s ago)" -ForegroundColor Green }
        elseif ($age -ge 0) { Write-Host "   Device: no reading for $([math]::Round($age / 60)) min. Check that the ESP32 is powered; it reconnects by itself within a minute or two." -ForegroundColor Yellow }
    } catch { $ErrorActionPreference = 'Stop' }
}

Write-Host ''
Write-Host "SIQAYA is running:  $web" -ForegroundColor Green
if (-not $NoBrowser) { Start-Process $web }
