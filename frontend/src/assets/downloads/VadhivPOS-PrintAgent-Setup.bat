@echo off
title Vadhiv POS Print Agent - One-Time Setup
echo ============================================
echo   Vadhiv POS Print Agent - One-Time Setup
echo ============================================
echo.

set "INSTALL_DIR=%LOCALAPPDATA%\VadhivPOS"
set "AGENT_PS1=%INSTALL_DIR%\windows-print-agent.ps1"
set "STARTUP_BAT=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup\VadhivPOS-PrintAgent.bat"

if not exist "%INSTALL_DIR%" mkdir "%INSTALL_DIR%"

echo [1/3] Downloading latest print agent...
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12; Invoke-WebRequest -Uri 'https://vadiv.vercel.app/assets/downloads/windows-print-agent.ps1' -OutFile '%AGENT_PS1%' -UseBasicParsing"
if errorlevel 1 (
    echo.
    echo ERROR: Could not download print agent. Check your internet connection and try again.
    pause
    exit /b 1
)

echo [2/3] Configuring automatic startup with Windows...
(
    echo @echo off
    echo start "" /min powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%AGENT_PS1%"
) > "%STARTUP_BAT%"

echo [3/3] Starting print agent in the background...
start "" /min powershell.exe -NoProfile -ExecutionPolicy Bypass -WindowStyle Hidden -File "%AGENT_PS1%"

timeout /t 2 /nobreak >nul
echo.
echo Checking printer status...
powershell.exe -NoProfile -ExecutionPolicy Bypass -Command "try { $r = Invoke-RestMethod -Uri 'http://127.0.0.1:9100/health' -TimeoutSec 4; Write-Host ('SUCCESS! Connected printer: ' + ($(if ($r.printer) { $r.printer } else { 'Waiting for USB printer' }))) -ForegroundColor Green } catch { Write-Host 'Agent started. Refresh the Printer Setup dialog and click Check Connection.' -ForegroundColor Yellow }"
echo.
echo Done! The print agent will now start automatically every time Windows boots.
echo You can close this window and print from https://vadiv.vercel.app/
echo.
pause
