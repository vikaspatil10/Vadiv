# One-time setup: installs Vadhiv POS Print Agent to auto-start in the background on Windows login
# and launches it immediately.
#
# Usage (run once from frontend folder):
#   powershell -ExecutionPolicy Bypass -File .\scripts\install-print-agent-autostart.ps1

$scriptDir = Split-Path -Parent $MyInvocation.MyCommand.Path
$agentScript = Join-Path $scriptDir "windows-print-agent.ps1"

if (-not (Test-Path $agentScript)) {
    Write-Host "Could not find windows-print-agent.ps1 at $agentScript" -ForegroundColor Red
    exit 1
}

$startupDir = [Environment]::GetFolderPath("Startup")
$launcherPath = Join-Path $startupDir "VadhivPOS-PrintAgent.bat"

$batContent = "@echo off`r`nstart `"`" /min powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$agentScript`"`r`n"
Set-Content -Path $launcherPath -Value $batContent -Encoding ASCII

Write-Host "Installed auto-start launcher at: $launcherPath" -ForegroundColor Green
Write-Host "Starting Vadhiv POS Print Agent now in the background..." -ForegroundColor Cyan

Start-Process -FilePath "powershell.exe" `
    -ArgumentList "-NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File `"$agentScript`"" `
    -WindowStyle Hidden

Write-Host "Done! Print agent will now start automatically whenever Windows starts." -ForegroundColor Green
Write-Host "Check status at: http://127.0.0.1:9100/health" -ForegroundColor DarkGray
