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
set "NO_RESTART=0"
set "KEEP_PLUGIN=0"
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
if /I "%~1"=="--no-restart" set "NO_RESTART=1"
if /I "%~1"=="--keep-plugin" set "KEEP_PLUGIN=1"
if /I "%~1"=="--remove-plugin" set "KEEP_PLUGIN=0"
set /a ARG_IDX+=1
set "RAW_ARG_%ARG_IDX%=%~1"
shift
goto scan_args
:scan_args_done

echo ========================================================
echo   Rudex v6.4.4 -- Uninstaller (Restore English UI)
echo ========================================================
echo.

set "UNINSTALL_JS=%SCRIPT_DIR%skills\rudex\scripts\uninstall.js"
if not exist "%UNINSTALL_JS%" (
  echo [ERROR] Uninstaller script not found: "%UNINSTALL_JS%"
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
  echo [ERROR] Neither Node.js ^>=18 nor Antigravity.exe was found to run uninstall.js.
  call :maybe_pause
  exit /b 1
)

set "WAS_RUNNING=0"
tasklist /FI "IMAGENAME eq Antigravity.exe" 2>nul | find /I "Antigravity.exe" >nul
if not errorlevel 1 set "WAS_RUNNING=1"

set "CLOSED_APP=0"
if "%WAS_RUNNING%"=="1" (
  if "%FORCE_CLOSE%"=="1" (
    echo Closing Antigravity before restoring stock English UI...
    call :stop_antigravity
    set "CLOSED_APP=1"
  ) else if "%NO_RESTART%"=="1" (
    echo Skipping closing Antigravity (--no-restart^). Restart Antigravity manually afterward.
  ) else if "%NO_PAUSE%"=="1" (
    echo Non-interactive mode without --force -- skipping Antigravity close.
  ) else (
    echo Antigravity is currently running. Close it now to safely restore stock English UI?
    choice /C YN /M "Close Antigravity before restoring stock English UI"
    if not errorlevel 2 (
      call :stop_antigravity
      set "CLOSED_APP=1"
    ) else (
      echo Continuing without closing Antigravity -- restart it manually afterward.
    )
  )
)

if "%STRIP_PAUSE%"=="1" goto do_run_stripped
if "%RUNTIME_MODE%"=="node" goto do_run_node
setlocal
set "ELECTRON_RUN_AS_NODE=1"
set "ELECTRON_NO_ASAR=1"
"%AGY_EXE%" "%UNINSTALL_JS%" %*
set "EC=%ERRORLEVEL%"
endlocal & set "EXIT_CODE=%EC%"
goto after_run
:do_run_node
for %%E in ("%NODE_BIN%") do set "NODE_EXT=%%~xE"
if /I "%NODE_EXT%"==".cmd" goto do_run_node_call
if /I "%NODE_EXT%"==".bat" goto do_run_node_call
"%NODE_BIN%" "%UNINSTALL_JS%" %*
set "EXIT_CODE=%ERRORLEVEL%"
goto after_run
:do_run_node_call
call "%NODE_BIN%" "%UNINSTALL_JS%" %*
set "EXIT_CODE=%ERRORLEVEL%"
goto after_run
:do_run_stripped
set "_STRIP_JS=const cp=require('child_process');const a=process.argv.slice(2).filter(function(x){const l=x.toLowerCase();return l==='--no-pause'?false:l!=='--non-interactive';});const r=cp.spawnSync(process.execPath,[process.argv[1]].concat(a),{stdio:'inherit'});process.exit(r.status===null?1:r.status);"
if "%RUNTIME_MODE%"=="node" goto do_run_stripped_node
setlocal
set "ELECTRON_RUN_AS_NODE=1"
set "ELECTRON_NO_ASAR=1"
"%AGY_EXE%" -e "%_STRIP_JS%" "%UNINSTALL_JS%" %*
set "EC=%ERRORLEVEL%"
endlocal & set "EXIT_CODE=%EC%"
goto after_run
:do_run_stripped_node
for %%E in ("%NODE_BIN%") do set "NODE_EXT=%%~xE"
if /I "%NODE_EXT%"==".cmd" goto do_run_stripped_node_call
if /I "%NODE_EXT%"==".bat" goto do_run_stripped_node_call
"%NODE_BIN%" -e "%_STRIP_JS%" "%UNINSTALL_JS%" %*
set "EXIT_CODE=%ERRORLEVEL%"
goto after_run
:do_run_stripped_node_call
call "%NODE_BIN%" -e "%_STRIP_JS%" "%UNINSTALL_JS%" %*
set "EXIT_CODE=%ERRORLEVEL%"
goto after_run
:after_run

if not "%EXIT_CODE%"=="0" (
  echo.
  echo [ERROR] Uninstall finished with errors ^(code %EXIT_CODE%^).
  call :maybe_pause
  exit /b %EXIT_CODE%
)

echo.
if "%KEEP_PLUGIN%"=="1" (
  echo Stock English Antigravity UI restored cleanly ^(plugin kept via --keep-plugin^).
) else (
  echo Rudex removed and stock English Antigravity UI restored cleanly.
)
if "%NO_RESTART%"=="1" exit /b 0
if "%CLOSED_APP%"=="1" if defined AGY_EXE if "%NO_PAUSE%"=="0" (
  choice /C YN /M "Launch Antigravity now"
  if not errorlevel 2 start "" "%AGY_EXE%"
)
if "%NO_PAUSE%"=="0" ping -n 3 127.0.0.1 >nul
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
