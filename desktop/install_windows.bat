@echo off
setlocal EnableDelayedExpansion

REM Temperance v2 — Windows Installer
REM Installs into %ProgramData%\TemperanceV2, sets up venv + OCR dependencies,
REM registers an auto-starting / auto-restarting Task Scheduler logger in the
REM interactive desktop session (required for window titles and in-app OCR),
REM and creates a Desktop shortcut for the minimal status UI.

net session >nul 2>&1
if %errorLevel% neq 0 (
  echo Please run this installer as Administrator.
  pause
  exit /b 1
)

set "SCRIPT_DIR=%~dp0"
set "INSTALL_DIR=%ProgramData%\TemperanceV2"
set "DATA_DIR=%INSTALL_DIR%\data"

echo Installing Temperance v2 to %INSTALL_DIR%...
mkdir "%INSTALL_DIR%\desktop\assets" 2>nul
mkdir "%DATA_DIR%" 2>nul

xcopy /Y /Q "%SCRIPT_DIR%*.py" "%INSTALL_DIR%\desktop\" >nul
copy /Y "%SCRIPT_DIR%requirements.txt" "%INSTALL_DIR%\desktop\requirements.txt" >nul
if exist "%SCRIPT_DIR%assets" xcopy /Y /Q /E "%SCRIPT_DIR%assets\*" "%INSTALL_DIR%\desktop\assets\" >nul
if exist "%SCRIPT_DIR%..\extension-chromium" xcopy /Y /Q /E "%SCRIPT_DIR%..\extension-chromium\*" "%INSTALL_DIR%\extension-chromium\" >nul
if exist "%SCRIPT_DIR%..\extension-firefox" xcopy /Y /Q /E "%SCRIPT_DIR%..\extension-firefox\*" "%INSTALL_DIR%\extension-firefox\" >nul

REM Allow signed-in user to read/write the shared data dir for app_ui.py
icacls "%DATA_DIR%" /grant "BUILTIN\Users:(OI)(CI)M" /T /Q >nul

echo Creating Python virtual environment...
python -m venv "%INSTALL_DIR%\venv"
if %errorLevel% neq 0 (
  echo Python 3.10+ is required on PATH. Install from https://python.org and re-run.
  pause
  exit /b 1
)

"%INSTALL_DIR%\venv\Scripts\pip.exe" install --quiet --upgrade pip
"%INSTALL_DIR%\venv\Scripts\pip.exe" install --quiet -r "%INSTALL_DIR%\desktop\requirements.txt"

REM Helper launcher scripts (windowless Python watchdog + UI launcher)
(
  echo @echo off
  echo set "TEMPERANCE_V2_DATA_DIR=%DATA_DIR%"
  echo cd /d "%INSTALL_DIR%"
  echo start "" "%INSTALL_DIR%\venv\Scripts\pythonw.exe" -m desktop.service_manager --watchdog --data-dir "%DATA_DIR%"
) > "%INSTALL_DIR%\run_daemon.bat"

(
  echo @echo off
  echo set "TEMPERANCE_V2_DATA_DIR=%DATA_DIR%"
  echo cd /d "%INSTALL_DIR%"
  echo start "" "%INSTALL_DIR%\venv\Scripts\pythonw.exe" -m desktop.app_ui
) > "%INSTALL_DIR%\TemperanceV2.bat"

REM Register auto-starting + auto-restarting Task Scheduler task (XML with RestartOnFailure),
REM HKCU\Run logon backup, and start the windowless watchdog immediately.
set "TEMPERANCE_V2_DATA_DIR=%DATA_DIR%"
set "PYTHONPATH=%INSTALL_DIR%"
"%INSTALL_DIR%\venv\Scripts\python.exe" -m desktop.service_manager --install --data-dir "%DATA_DIR%"

REM Create Desktop AND all-users Start Menu shortcuts pointing to TemperanceV2.bat
powershell -NoProfile -Command "$ws=New-Object -ComObject WScript.Shell; foreach ($dir in @([Environment]::GetFolderPath('CommonDesktopDirectory'), [Environment]::GetFolderPath('CommonPrograms'))) { if ($dir) { $s=$ws.CreateShortcut($dir + '\Temperance.lnk'); $s.TargetPath='%INSTALL_DIR%\TemperanceV2.bat'; $s.WorkingDirectory='%INSTALL_DIR%'; $s.IconLocation='%INSTALL_DIR%\desktop\assets\temperance.ico'; $s.Save() } }"

echo.
echo Temperance v2 installed and running!
echo Open "Temperance" from your Start Menu or Desktop to link your account and run the First-Time Readiness Audit.
pause
