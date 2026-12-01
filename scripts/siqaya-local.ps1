<#
.SYNOPSIS  Runs the whole SIQAYA stack on this computer: broker, Redis, ingest worker, API and web.
.EXAMPLE   .\scripts\siqaya-local.ps1 start
           .\scripts\siqaya-local.ps1 status
           .\scripts\siqaya-local.ps1 stop
           .\scripts\siqaya-local.ps1 build      # rebuild the web app (after changing the frontend)
First run: python scripts\local_setup.py --lan-ip <this PC's Wi-Fi address> --database sqlite:///C:/path/siqaya-prod.db
#>
param([Parameter(Position = 0)][ValidateSet('start', 'stop', 'status', 'build', 'restart')][string]$Action = 'status')

$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$local = Join-Path $root 'infrastructure\local'
$logs = Join-Path $local 'logs'
$envFile = Join-Path $local '.env.local'
$python = Join-Path $root '.venv\Scripts\python.exe'
$web = Join-Path $root 'apps\web'
$apiPort = 8000
$webPort = 3100

function Load-Env {
    if (-not (Test-Path $envFile)) { throw "Missing $envFile. Run scripts\local_setup.py first." }
    Get-Content $envFile | Where-Object { $_ -match '^[A-Za-z_]+=' } | ForEach-Object {
        $name, $value = $_ -split '=', 2
        Set-Item -Path "Env:$name" -Value $value
    }
}
function Listening($port) { [bool](Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) }
function Stop-Port($port) {
    Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | ForEach-Object { Stop-Process -Id $_.OwningProcess -Force -ErrorAction SilentlyContinue }
}
function Stop-Worker {
    Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -match 'app\.worker' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
}
function Wait-Port($port, $seconds = 30) {
    for ($i = 0; $i -lt $seconds; $i++) { if (Listening $port) { return $true }; Start-Sleep 1 }
    return $false
}
function Start-Quiet($file, $arguments, $workdir, $name) {
    New-Item -ItemType Directory -Force $logs | Out-Null
    Start-Process -FilePath $file -ArgumentList $arguments -WorkingDirectory $workdir -WindowStyle Hidden `
        -RedirectStandardOutput (Join-Path $logs "$name.out.log") -RedirectStandardError (Join-Path $logs "$name.err.log")
}

switch ($Action) {
    'build' {
        Load-Env
        $env:NEXT_PUBLIC_LIVE_ORIGIN = "ws://localhost:$apiPort"   # local development has no WebSocket-capable proxy
        Push-Location $web; npm run build; Pop-Location
    }
    'start' {
        Load-Env
        docker compose -f (Join-Path $local 'docker-compose.yml') up -d | Out-Null
        if (-not (Test-Path (Join-Path $web '.next\BUILD_ID'))) { & $PSCommandPath build }
        $api = Join-Path $root 'apps\api'
        if (-not (Listening $apiPort)) { Start-Quiet $python "-m uvicorn app.main:app --host 127.0.0.1 --port $apiPort" $api 'api' }
        if (-not (Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -match 'app\.worker' })) {
            $env:MQTT_WORKER_PASSWORD = $env:MQTT_WORKER_PASSWORD
            Start-Quiet $python '-m app.worker' $api 'worker'
        }
        if (-not (Listening $webPort)) { Start-Quiet 'npx.cmd' "next start --hostname 127.0.0.1 --port $webPort" $web 'web' }
        [void](Wait-Port $apiPort); [void](Wait-Port $webPort)
        & $PSCommandPath status
    }
    'stop' {
        Stop-Port $webPort; Stop-Port $apiPort; Stop-Worker
        docker compose -f (Join-Path $local 'docker-compose.yml') stop | Out-Null
        'stopped'
    }
    'restart' { & $PSCommandPath stop; & $PSCommandPath start }
    'status' {
        Load-Env
        $rows = @(
            [pscustomobject]@{ Part = 'Broker (MQTT 8883)'; Up = (Listening 8883); Detail = "devices connect to $($env:MQTT_PUBLIC_HOST):8883" },
            [pscustomobject]@{ Part = 'Redis (6379)'; Up = (Listening 6379); Detail = 'live updates' },
            [pscustomobject]@{ Part = "API ($apiPort)"; Up = (Listening $apiPort); Detail = $env:DATABASE_URL },
            [pscustomobject]@{ Part = 'Ingest worker'; Up = [bool](Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -match 'app\.worker' }); Detail = 'stores readings from the broker' },
            [pscustomobject]@{ Part = "Web ($webPort)"; Up = (Listening $webPort); Detail = "http://localhost:$webPort" }
        )
        $rows | Format-Table -AutoSize
    }
}
