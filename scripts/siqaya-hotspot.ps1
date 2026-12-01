<#
SIQAYA device network: the PC itself offers a private 2.4 GHz Wi-Fi network (Windows Mobile Hotspot) that the ESP32 joins.
The ESP32 then reaches the broker at a fixed address (192.168.137.1) without going through the home router, which may
isolate wireless clients from each other. Internet sharing stays on, so the device can still reach time servers.

    scripts\siqaya-hotspot.ps1 setup    # first time: create name + password, apply, start (idempotent)
    scripts\siqaya-hotspot.ps1 start
    scripts\siqaya-hotspot.ps1 stop
    scripts\siqaya-hotspot.ps1 status
    scripts\siqaya-hotspot.ps1 watch    # keep it on: Windows switches an idle hotspot off after about five minutes

The password is generated once and kept in infrastructure\local\.env.local (git-ignored). It is never printed.
#>
param([ValidateSet('setup','start','stop','status','watch')][string]$Action = 'status')

$ErrorActionPreference = 'Stop'
$root = Split-Path -Parent $PSScriptRoot
$envFile = Join-Path $root 'infrastructure\local\.env.local'

[void][Windows.Networking.Connectivity.NetworkInformation,Windows.Networking.Connectivity,ContentType=WindowsRuntime]
[void][Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager,Windows.Networking.NetworkOperators,ContentType=WindowsRuntime]
Add-Type -AssemblyName System.Runtime.WindowsRuntime
$asTask = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncOperation`1' })[0]
function Wait-Operation($operation, $resultType) {
    $task = $asTask.MakeGenericMethod($resultType).Invoke($null, @($operation)); $task.Wait(-1) | Out-Null; $task.Result
}
$asTaskAction = ([System.WindowsRuntimeSystemExtensions].GetMethods() | Where-Object { $_.Name -eq 'AsTask' -and $_.GetParameters().Count -eq 1 -and -not $_.IsGenericMethod -and $_.GetParameters()[0].ParameterType.Name -eq 'IAsyncAction' })[0]
function Wait-Action($action) {
    $task = $asTaskAction.Invoke($null, @($action)); $task.Wait(-1) | Out-Null
}

function Read-Env {
    $values = @{}
    if (Test-Path $envFile) { Get-Content $envFile | ForEach-Object { if ($_ -match '^([^#=]+)=(.*)$') { $values[$Matches[1]] = $Matches[2].Trim() } } }
    $values
}

function Get-Manager {
    $profile = [Windows.Networking.Connectivity.NetworkInformation]::GetInternetConnectionProfile()
    if (-not $profile) { throw 'The PC has no internet connection to share. Connect it to Wi-Fi or Ethernet first.' }
    [Windows.Networking.NetworkOperators.NetworkOperatorTetheringManager]::CreateFromConnectionProfile($profile)
}

$values = Read-Env
$manager = Get-Manager

switch ($Action) {
    'status' {
        $configuration = $manager.GetCurrentAccessPointConfiguration()
        [pscustomobject]@{ State = $manager.TetheringOperationalState; Network = $configuration.Ssid; Band = $configuration.Band; Clients = $manager.ClientCount; Address = '192.168.137.1' } | Format-List
    }
    'watch' {
        'watching the hotspot, press Ctrl+C to stop'
        while ($true) {
            try {
                $manager = Get-Manager
                if ($manager.TetheringOperationalState -ne 'On') {
                    $result = Wait-Operation ($manager.StartTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult])
                    "$(Get-Date -Format HH:mm:ss) hotspot was off, restarted: $($result.Status)"
                }
            } catch { "$(Get-Date -Format HH:mm:ss) $($_.Exception.Message)" }
            Start-Sleep -Seconds 20
        }
    }
    'stop' {
        [void](Wait-Operation ($manager.StopTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult]))
        'hotspot stopped'
    }
    default {   # setup | start
        if ($Action -eq 'setup' -or -not $values['HOTSPOT_PASSWORD']) {
            if (-not $values['HOTSPOT_PASSWORD']) {
                $bytes = New-Object byte[] 12; [Security.Cryptography.RandomNumberGenerator]::Create().GetBytes($bytes)
                $values['HOTSPOT_SSID'] = 'SIQAYA-Link'
                $values['HOTSPOT_PASSWORD'] = ([BitConverter]::ToString($bytes) -replace '-', '').ToLower()
                Add-Content -Path $envFile -Value "HOTSPOT_SSID=$($values['HOTSPOT_SSID'])`nHOTSPOT_PASSWORD=$($values['HOTSPOT_PASSWORD'])"
            }
            $configuration = New-Object Windows.Networking.NetworkOperators.NetworkOperatorTetheringAccessPointConfiguration
            $configuration.Ssid = $values['HOTSPOT_SSID']
            $configuration.Passphrase = $values['HOTSPOT_PASSWORD']
            $configuration.Band = [Windows.Networking.NetworkOperators.TetheringWiFiBand]::TwoPointFourGigahertz   # the ESP32 has no 5 GHz radio
            Wait-Action ($manager.ConfigureAccessPointAsync($configuration))
        }
        if ($manager.TetheringOperationalState -ne 'On') {
            $result = Wait-Operation ($manager.StartTetheringAsync()) ([Windows.Networking.NetworkOperators.NetworkOperatorTetheringOperationResult])
            if ($result.Status -ne 'Success') { throw "Could not start the hotspot: $($result.Status) $($result.AdditionalErrorMessage)" }
        }
        "hotspot '$($values['HOTSPOT_SSID'])' is on, the PC answers devices at 192.168.137.1"
    }
}
