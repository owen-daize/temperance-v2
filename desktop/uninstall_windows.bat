@echo off
setlocal

REM Temperance v2 — Windows Uninstaller (alerts accountability partner before removal)

net session >nul 2>&1
if %errorLevel% neq 0 (
  echo Please run this uninstaller as Administrator.
  pause
  exit /b 1
)

set "INSTALL_DIR=%ProgramData%\TemperanceV2"
set "DATA_DIR=%INSTALL_DIR%\data"

if exist "%INSTALL_DIR%\venv\Scripts\python.exe" (
  echo Notifying accountability partner of uninstall...
  set "TEMPERANCE_V2_DATA_DIR=%DATA_DIR%"
  set "PYTHONPATH=%INSTALL_DIR%"
  "%INSTALL_DIR%\venv\Scripts\python.exe" -c "from desktop import store, logger_daemon; store.init_db(); logger_daemon.notify_logging_state('stop_by_user', 'Temperance v2 was uninstalled on Windows')"
)

schtasks /End /TN "TemperanceV2Logger" >nul 2>&1
schtasks /Delete /TN "TemperanceV2Logger" /F >nul 2>&1
reg delete "HKCU\Software\Microsoft\Windows\CurrentVersion\Run" /v "TemperanceV2Logger" /f >nul 2>&1
reg delete "HKLM\Software\Microsoft\Windows\CurrentVersion\Run" /v "TemperanceV2Logger" /f >nul 2>&1
powershell -NoProfile -Command "Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*desktop.service_manager*' -or $_.CommandLine -like '*desktop.logger_daemon*' -or $_.CommandLine -like '*desktop.app_ui*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }" >nul 2>&1

REM Remove Temperance browser policies cleanly (Chromium/Edge/Brave/Vivaldi/Opera)
powershell -NoProfile -Command "$roots=@('HKLM:\SOFTWARE\Policies\Google\Chrome','HKLM:\SOFTWARE\Policies\Microsoft\Edge','HKLM:\SOFTWARE\Policies\BraveSoftware\Brave','HKLM:\SOFTWARE\Policies\Vivaldi','HKLM:\SOFTWARE\Policies\Opera Software','HKLM:\SOFTWARE\Policies\Chromium'); foreach($r in $roots){ if(Test-Path $r){ foreach($v in @('IncognitoModeAvailability','BrowserGuestModeEnabled','BrowserAddPersonEnabled','TorDisabled')){ Remove-ItemProperty -Path $r -Name $v -ErrorAction SilentlyContinue }; $fl=$r+'\ExtensionInstallForcelist'; if(Test-Path $fl){ $props=(Get-ItemProperty -Path $fl).PSObject.Properties | Where-Object { $_.Value -like '*127.0.0.1:8080/v2/update.xml*' }; foreach($p in $props){ Remove-ItemProperty -Path $fl -Name $p.Name -ErrorAction SilentlyContinue } } } }" >nul 2>&1

del /F /Q "%PUBLIC%\Desktop\Temperance.lnk" >nul 2>&1
del /F /Q "%PUBLIC%\Desktop\Temperance v2.lnk" >nul 2>&1
del /F /Q "%ProgramData%\Microsoft\Windows\Start Menu\Programs\Temperance.lnk" >nul 2>&1
del /F /Q "%APPDATA%\Microsoft\Windows\Start Menu\Programs\Temperance.lnk" >nul 2>&1
rmdir /S /Q "%INSTALL_DIR%" >nul 2>&1

echo Temperance v2 removed.
pause
