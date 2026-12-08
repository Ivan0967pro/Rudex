@echo off
chcp 65001 >nul
setlocal DisableDelayedExpansion
set "SCRIPT_DIR=%~dp0"
set "AGY_EXE="
if exist "%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe" set "AGY_EXE=%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%LOCALAPPDATA%\Antigravity\Antigravity.exe" set "AGY_EXE=%LOCALAPPDATA%\Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles%\antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles%\antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles%\Antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles%\Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles(x86)%\Antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles(x86)%\Antigravity\Antigravity.exe"

echo ========================================================
echo   Rudex v6.3.1 -- Installer ^& Antigravity Patcher
echo ========================================================
echo.

set "INSTALL_JS=%SCRIPT_DIR%skills\rudex\scripts\install.js"
if not exist "%INSTALL_JS%" (
  echo [ERROR] Installer script not found: "%INSTALL_JS%"
  pause
  exit /b 1
)

set "RUNTIME_MODE="
where node >nul 2>&1
if not errorlevel 1 (
  set "RUNTIME_MODE=node"
) else if defined AGY_EXE (
  set "RUNTIME_MODE=electron"
) else (
  echo [ERROR] Neither Node.js nor Antigravity.exe was found.
  echo Please install Antigravity or Node.js first.
  pause
  exit /b 1
)

set "WAS_RUNNING=0"
tasklist /FI "IMAGENAME eq Antigravity.exe" 2>nul | find /I "Antigravity.exe" >nul
if not errorlevel 1 set "WAS_RUNNING=1"

set "FORCE_CLOSE=0"
set "READONLY_MODE=0"
set "NO_RESTART=0"
call :parse_args %*

set "CLOSED_APP=0"
set "ON_EXIT_FLAG="
if "%READONLY_MODE%"=="0" if "%WAS_RUNNING%"=="1" (
  if "%FORCE_CLOSE%"=="1" (
    echo Stopping running Antigravity process...
    taskkill /F /IM Antigravity.exe >nul 2>&1
    ping -n 3 127.0.0.1 >nul
    set "CLOSED_APP=1"
  ) else if "%NO_RESTART%"=="1" (
    echo Skipping Antigravity restart (--no-restart^) -- arming passive on-exit activator.
    set "ON_EXIT_FLAG=--on-exit-activate"
  ) else (
    echo Antigravity is currently running. Close it now to safely apply files?
    choice /C YN /M "Close Antigravity and install Rudex now"
    if not errorlevel 2 (
      taskkill /F /IM Antigravity.exe >nul 2>&1
      ping -n 3 127.0.0.1 >nul
      set "CLOSED_APP=1"
    ) else (
      echo Continuing without closing Antigravity -- arming passive on-exit activator.
      set "ON_EXIT_FLAG=--on-exit-activate"
    )
  )
)

echo Applying Rudex localization, studio, and hooks...
if "%RUNTIME_MODE%"=="node" (
  node "%INSTALL_JS%" --sync-plugin %ON_EXIT_FLAG% %*
) else (
  set "ELECTRON_RUN_AS_NODE=1"
  set "ELECTRON_NO_ASAR=1"
  "%AGY_EXE%" "%INSTALL_JS%" --sync-plugin %ON_EXIT_FLAG% %*
  set "ELECTRON_RUN_AS_NODE="
  set "ELECTRON_NO_ASAR="
)
set "EXIT_CODE=%ERRORLEVEL%"

if not "%EXIT_CODE%"=="0" (
  echo.
  echo [ERROR] Installation failed with code %EXIT_CODE%.
  pause
  exit /b %EXIT_CODE%
)

if "%READONLY_MODE%"=="1" exit /b 0
echo.
echo Rudex v6.3.1 installed cleanly!
if "%NO_RESTART%"=="1" (
  if defined ON_EXIT_FLAG (
    echo Close and reopen Antigravity once -- the passive on-exit activator will unlock app.asar automatically.
  ) else (
    echo Launch or restart Antigravity manually to activate Rudex (--no-restart^).
  )
  exit /b 0
)
if "%CLOSED_APP%"=="1" (
  if defined AGY_EXE (
    echo Relaunching Antigravity...
    start "" "%AGY_EXE%"
  ) else (
    echo Launch or restart Antigravity to activate Rudex.
  )
) else if defined ON_EXIT_FLAG (
  echo Close and reopen Antigravity once -- the passive on-exit activator will unlock app.asar automatically.
) else (
  echo Launch or restart Antigravity to activate Rudex.
)
ping -n 4 127.0.0.1 >nul
exit /b 0

:parse_args
if "%~1"=="" goto :eof
if /I "%~1"=="--force" set "FORCE_CLOSE=1"
if /I "%~1"=="-f" set "FORCE_CLOSE=1"
if /I "%~1"=="--dry-run" set "READONLY_MODE=1"
if /I "%~1"=="--status" set "READONLY_MODE=1"
if /I "%~1"=="--check" set "READONLY_MODE=1"
if /I "%~1"=="--diagnostics" set "READONLY_MODE=1"
if /I "%~1"=="--clean-cache" set "READONLY_MODE=1"
if /I "%~1"=="--print-resources" set "READONLY_MODE=1"
if /I "%~1"=="--plugin-only" set "READONLY_MODE=1"
if /I "%~1"=="--no-restart" set "NO_RESTART=1"
shift
goto :parse_args
