<#
.SYNOPSIS
  Register the EEARS watchdog as a Windows scheduled task.

.DESCRIPTION
  Runs reservation-backend/scripts/ops-watchdog.js every few minutes. The watchdog
  checks /api/health, PM2 crash loops and backup freshness, and notifies LINE
  (OPS_ALERT_LINE_CHANNEL_TOKEN + OPS_ALERT_LINE_TO) and/or email (OPS_ALERT_EMAIL_TO)
  from reservation-backend/.env when a check starts failing or recovers.

  Must run from an elevated PowerShell: the task uses S4U logon so it keeps running
  when nobody is signed in, and Windows only allows administrators to register that.

.PARAMETER IntervalMinutes
  How often the watchdog runs. Default 5.

.PARAMETER Uninstall
  Remove the scheduled task.

.EXAMPLE
  powershell -NoProfile -ExecutionPolicy Bypass -File scripts\ops\setup-watchdog.ps1
#>
[CmdletBinding()]
param(
  [ValidateRange(1, 60)][int]$IntervalMinutes = 5,
  [switch]$Uninstall
)

$common = Join-Path $PSScriptRoot '_common.ps1'
. $common

$taskName = 'EEARS Watchdog'

if ($Uninstall) {
  if (Get-ScheduledTask -TaskName $taskName -ErrorAction SilentlyContinue) {
    Unregister-ScheduledTask -TaskName $taskName -Confirm:$false
    Write-EearsStep "Removed scheduled task '$taskName'" -Level OK
  }
  else {
    Write-EearsStep "Scheduled task '$taskName' not found" -Level WARN
  }
  exit 0
}

Ensure-EearsOpsPath
Assert-CommandExists 'node'

$repoRoot = Get-EearsRepoRoot
$backendDir = Join-Path $repoRoot 'reservation-backend'
$script = Join-Path $backendDir 'scripts\ops-watchdog.js'
$envFile = Join-Path $backendDir '.env'

if (-not (Test-Path -LiteralPath $script)) {
  throw "Missing watchdog script: $script"
}
$hasLine = (Select-String -LiteralPath $envFile -Pattern '^\s*OPS_ALERT_LINE_CHANNEL_TOKEN\s*=\s*\S' -Quiet) -and
  (Select-String -LiteralPath $envFile -Pattern '^\s*OPS_ALERT_LINE_TO\s*=\s*\S' -Quiet)
$hasEmail = Select-String -LiteralPath $envFile -Pattern '^\s*OPS_ALERT_EMAIL_TO\s*=\s*\S' -Quiet
if (-not ($hasLine -or $hasEmail)) {
  throw "Set OPS_ALERT_LINE_CHANNEL_TOKEN + OPS_ALERT_LINE_TO or OPS_ALERT_EMAIL_TO in $envFile first, then run: node scripts\ops-watchdog.js --test"
}

$nodeExe = (Get-Command 'node').Source
$action = New-ScheduledTaskAction -Execute $nodeExe -Argument "`"$script`"" -WorkingDirectory $backendDir
$trigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) `
  -RepetitionInterval (New-TimeSpan -Minutes $IntervalMinutes)
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" -LogonType S4U -RunLevel Limited
$settings = New-ScheduledTaskSettingsSet -MultipleInstances IgnoreNew -StartWhenAvailable `
  -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries -ExecutionTimeLimit (New-TimeSpan -Minutes 2)

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger -Principal $principal `
  -Settings $settings -Description 'EEARS: health, PM2 crash loop and backup alerts (scripts/ops/setup-watchdog.ps1)' `
  -Force | Out-Null

Write-EearsStep "Registered '$taskName' (every $IntervalMinutes min as $env:USERNAME)" -Level OK
Write-Host '  Last result:  Get-ScheduledTaskInfo -TaskName "EEARS Watchdog"'
Write-Host "  Run log:      $env:LOCALAPPDATA\EEARS\ops-watchdog.log"
Write-Host '  Remove:       powershell -File scripts\ops\setup-watchdog.ps1 -Uninstall'
exit 0
