@echo off
chcp 65001 >nul 2>&1
setlocal DisableDelayedExpansion
set "SCRIPT_DIR=%~dp0"
set "AGY_EXE="
if exist "%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe" set "AGY_EXE=%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%LOCALAPPDATA%\Programs\Antigravity\Antigravity.exe" set "AGY_EXE=%LOCALAPPDATA%\Programs\Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%LOCALAPPDATA%\Programs\Google Antigravity\Antigravity.exe" set "AGY_EXE=%LOCALAPPDATA%\Programs\Google Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%LOCALAPPDATA%\Antigravity\Antigravity.exe" set "AGY_EXE=%LOCALAPPDATA%\Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles%\antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles%\antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles%\Antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles%\Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles%\Google Antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles%\Google Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles(x86)%\Antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles(x86)%\Antigravity\Antigravity.exe"

set "FORCE_CLOSE=0"
set "READONLY_MODE=0"
set "NO_RESTART=0"
set "NO_PAUSE=0"
set "STRIP_PAUSE=0"
set "ARG_IDX=0"
if defined CI set "NO_PAUSE=1"
if /I "%NONINTERACTIVE%"=="1" set "NO_PAUSE=1"
:scan_args
if "%~1"=="" goto scan_args_done
if /I "%~1"=="--no-pause" (
  set "NO_PAUSE=1"
  set "STRIP_PAUSE=1"
  shift
  goto scan_args
)
if /I "%~1"=="--non-interactive" (
  set "NO_PAUSE=1"
  set "STRIP_PAUSE=1"
  shift
  goto scan_args
)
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
set /a ARG_IDX+=1
set "RAW_ARG_%ARG_IDX%=%~1"
shift
goto scan_args
:scan_args_done

echo ========================================================
echo   Rudex v6.4.5 -- Installer ^& Antigravity Patcher
echo ========================================================
echo.

set "INSTALL_JS=%SCRIPT_DIR%skills\rudex\scripts\install.js"
if not exist "%INSTALL_JS%" (
  echo [ERROR] Installer script not found: "%INSTALL_JS%"
  call :maybe_pause
  exit /b 1
)

set "NODE_BIN="
for /f "delims=" %%I in ('where node.exe 2^>nul') do call :try_node "%%~fI"
if not defined NODE_BIN for /f "delims=" %%I in ('where node 2^>nul') do call :try_node "%%~fI"
if not defined NODE_BIN call :try_node "%ProgramFiles%\nodejs\node.exe"
if not defined NODE_BIN call :try_node "%LOCALAPPDATA%\Programs\nodejs\node.exe"
if not defined NODE_BIN if defined NVM_SYMLINK call :try_node "%NVM_SYMLINK%\node.exe"
if not defined NODE_BIN if defined VOLTA_HOME call :try_node "%VOLTA_HOME%\bin\node.exe"
if not defined NODE_BIN call :try_node "%LOCALAPPDATA%\Volta\bin\node.exe"
if not defined NODE_BIN call :try_node "%USERPROFILE%\.volta\bin\node.exe"
if not defined NODE_BIN call :try_node "%USERPROFILE%\scoop\apps\nodejs\current\node.exe"
if not defined NODE_BIN call :try_node "%USERPROFILE%\scoop\apps\nodejs-lts\current\node.exe"
if not defined NODE_BIN call :try_node "%USERPROFILE%\scoop\shims\node.exe"

set "RUNTIME_MODE="
if defined NODE_BIN (
  set "RUNTIME_MODE=node"
) else if defined AGY_EXE (
  set "RUNTIME_MODE=electron"
) else (
  echo [ERROR] Neither Node.js ^>=18 nor Antigravity.exe was found.
  echo Please install Antigravity or Node.js ^>=18 first.
  call :maybe_pause
  exit /b 1
)

set "WAS_RUNNING=0"
tasklist /FI "IMAGENAME eq Antigravity.exe" 2>nul | find /I "Antigravity.exe" >nul
if not errorlevel 1 set "WAS_RUNNING=1"

set "CLOSED_APP=0"
set "ON_EXIT_FLAG="
if "%READONLY_MODE%"=="0" if "%WAS_RUNNING%"=="1" (
  if "%FORCE_CLOSE%"=="1" (
    echo Stopping running Antigravity process...
    call :stop_antigravity
    set "CLOSED_APP=1"
  ) else if "%NO_RESTART%"=="1" (
    echo Skipping Antigravity restart (--no-restart^) -- arming passive on-exit activator.
    set "ON_EXIT_FLAG=--on-exit-activate"
  ) else if "%NO_PAUSE%"=="1" (
    echo Non-interactive mode without --force -- arming passive on-exit activator.
    set "ON_EXIT_FLAG=--on-exit-activate"
  ) else (
    echo Antigravity is currently running. Close it now to safely apply files?
    choice /C YN /M "Close Antigravity and install Rudex now"
    if not errorlevel 2 (
      call :stop_antigravity
      set "CLOSED_APP=1"
    ) else (
      echo Continuing without closing Antigravity -- arming passive on-exit activator.
      set "ON_EXIT_FLAG=--on-exit-activate"
    )
  )
)

echo Applying Rudex localization, studio, and hooks...
if "%STRIP_PAUSE%"=="1" goto do_run_stripped
if "%RUNTIME_MODE%"=="node" goto do_run_node
setlocal
set "ELECTRON_RUN_AS_NODE=1"
set "ELECTRON_NO_ASAR=1"
"%AGY_EXE%" "%INSTALL_JS%" --sync-plugin %ON_EXIT_FLAG% %*
set "EC=%ERRORLEVEL%"
endlocal & set "EXIT_CODE=%EC%"
goto after_run
:do_run_node
for %%E in ("%NODE_BIN%") do set "NODE_EXT=%%~xE"
if /I "%NODE_EXT%"==".cmd" goto do_run_node_call
if /I "%NODE_EXT%"==".bat" goto do_run_node_call
"%NODE_BIN%" "%INSTALL_JS%" --sync-plugin %ON_EXIT_FLAG% %*
set "EXIT_CODE=%ERRORLEVEL%"
goto after_run
:do_run_node_call
call "%NODE_BIN%" "%INSTALL_JS%" --sync-plugin %ON_EXIT_FLAG% %*
set "EXIT_CODE=%ERRORLEVEL%"
goto after_run
:do_run_stripped
set "_STRIP_JS=const cp=require('child_process');const a=process.argv.slice(2).filter(function(x){const l=x.toLowerCase();return l==='--no-pause'?false:l!=='--non-interactive';});const r=cp.spawnSync(process.execPath,[process.argv[1],'--sync-plugin'].concat(a),{stdio:'inherit'});process.exit(r.status===null?1:r.status);"
if "%RUNTIME_MODE%"=="node" goto do_run_stripped_node
setlocal
set "ELECTRON_RUN_AS_NODE=1"
set "ELECTRON_NO_ASAR=1"
"%AGY_EXE%" -e "%_STRIP_JS%" "%INSTALL_JS%" %ON_EXIT_FLAG% %*
set "EC=%ERRORLEVEL%"
endlocal & set "EXIT_CODE=%EC%"
goto after_run
:do_run_stripped_node
for %%E in ("%NODE_BIN%") do set "NODE_EXT=%%~xE"
if /I "%NODE_EXT%"==".cmd" goto do_run_stripped_node_call
if /I "%NODE_EXT%"==".bat" goto do_run_stripped_node_call
"%NODE_BIN%" -e "%_STRIP_JS%" "%INSTALL_JS%" %ON_EXIT_FLAG% %*
set "EXIT_CODE=%ERRORLEVEL%"
goto after_run
:do_run_stripped_node_call
call "%NODE_BIN%" -e "%_STRIP_JS%" "%INSTALL_JS%" %ON_EXIT_FLAG% %*
set "EXIT_CODE=%ERRORLEVEL%"
goto after_run
:after_run

if not "%EXIT_CODE%"=="0" (
  echo.
  echo [ERROR] Installation failed with code %EXIT_CODE%.
  call :maybe_pause
  exit /b %EXIT_CODE%
)

if "%READONLY_MODE%"=="1" exit /b 0
echo.
echo Rudex v6.4.5 installed cleanly!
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
if "%NO_PAUSE%"=="0" ping -n 4 127.0.0.1 >nul
exit /b 0

:try_node
if defined NODE_BIN exit /b 0
set "CAND=%~1"
if not defined CAND exit /b 0
if not exist "%CAND%" exit /b 0
for %%E in ("%CAND%") do set "CAND_EXT=%%~xE"
if /I "%CAND_EXT%"==".exe" goto try_node_exe
if /I "%CAND_EXT%"==".cmd" goto try_node_cmd
if /I "%CAND_EXT%"==".bat" goto try_node_cmd
exit /b 0

:try_node_exe
"%CAND%" -e "process.exit(parseInt(process.versions.node,10)>=18?0:1)" >nul 2>&1
if not errorlevel 1 set "NODE_BIN=%CAND%"
exit /b 0

:try_node_cmd
call "%CAND%" -e "process.exit(parseInt(process.versions.node,10)>=18?0:1)" >nul 2>&1
if not errorlevel 1 set "NODE_BIN=%CAND%"
exit /b 0

:invoke_node
for %%E in ("%NODE_BIN%") do set "NODE_EXT=%%~xE"
if /I "%NODE_EXT%"==".cmd" goto invoke_node_call
if /I "%NODE_EXT%"==".bat" goto invoke_node_call
"%NODE_BIN%" %*
exit /b %errorlevel%

:invoke_node_call
call "%NODE_BIN%" %*
exit /b %errorlevel%

:invoke_electron
setlocal
set "ELECTRON_RUN_AS_NODE=1"
set "ELECTRON_NO_ASAR=1"
"%AGY_EXE%" %*
set "EC=%ERRORLEVEL%"
endlocal & exit /b %EC%

:stop_antigravity
taskkill /IM Antigravity.exe >nul 2>&1
ping -n 4 127.0.0.1 >nul
tasklist /FI "IMAGENAME eq Antigravity.exe" 2>nul | find /I "Antigravity.exe" >nul
if not errorlevel 1 (
  taskkill /F /IM Antigravity.exe >nul 2>&1
  ping -n 3 127.0.0.1 >nul
)
exit /b 0

:maybe_pause
if "%NO_PAUSE%"=="1" exit /b 0
set "_RUDEX_CMDLINE=%cmdcmdline:"=%"
echo "%_RUDEX_CMDLINE%" | find /I "/c" >nul 2>&1
if not errorlevel 1 (
  echo "%_RUDEX_CMDLINE%" | find /I "%~nx0" >nul 2>&1
  if errorlevel 1 exit /b 0
)
pause
exit /b 0
