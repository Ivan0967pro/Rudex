@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul 2>&1
set "SCRIPT_DIR=%~dp0"
set "HOOK_JS=%SCRIPT_DIR%rudex-hook.js"

set "IS_PRETOOL="
:parse_args
if "%~1"=="" goto args_done
if /I "%~1"=="--event=PreToolUse" set "IS_PRETOOL=1"
if /I "%~1"=="--event" if /I "%~2"=="PreToolUse" set "IS_PRETOOL=1"
shift
goto parse_args
:args_done

if not exist "%HOOK_JS%" goto emit_fallback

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
if defined NODE_BIN goto run_node

set "AGY_EXE="
if exist "%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe" set "AGY_EXE=%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%LOCALAPPDATA%\Programs\Antigravity\Antigravity.exe" set "AGY_EXE=%LOCALAPPDATA%\Programs\Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%LOCALAPPDATA%\Programs\Google Antigravity\Antigravity.exe" set "AGY_EXE=%LOCALAPPDATA%\Programs\Google Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%LOCALAPPDATA%\Antigravity\Antigravity.exe" set "AGY_EXE=%LOCALAPPDATA%\Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles%\Antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles%\Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles%\antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles%\antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles%\Google Antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles%\Google Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles(x86)%\Antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles(x86)%\Antigravity\Antigravity.exe"

if not defined AGY_EXE goto emit_fallback

set "ELECTRON_RUN_AS_NODE=1"
set "ELECTRON_NO_ASAR=1"
"%AGY_EXE%" "%HOOK_JS%" %*
if errorlevel 1 goto emit_fallback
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

:run_node
for %%E in ("%NODE_BIN%") do set "NODE_EXT=%%~xE"
if /I "%NODE_EXT%"==".cmd" goto run_node_call
if /I "%NODE_EXT%"==".bat" goto run_node_call
"%NODE_BIN%" "%HOOK_JS%" %*
if errorlevel 1 goto emit_fallback
exit /b 0

:run_node_call
call "%NODE_BIN%" "%HOOK_JS%" %*
if errorlevel 1 goto emit_fallback
exit /b 0

:emit_fallback
if not defined IS_PRETOOL goto emit_fallback_empty
set "RUDEX_UD="
if defined AGY_STUDIO_USER_DATA set "RUDEX_UD=%AGY_STUDIO_USER_DATA%"
if not defined RUDEX_UD if defined AGY_STUDIO_USER_DATA_DIR set "RUDEX_UD=%AGY_STUDIO_USER_DATA_DIR%"
if not defined RUDEX_UD if defined ANTIGRAVITY_USER_DATA_DIR set "RUDEX_UD=%ANTIGRAVITY_USER_DATA_DIR%"
if not defined RUDEX_UD if defined APPDATA set "RUDEX_UD=%APPDATA%\Antigravity"
if not defined RUDEX_UD goto emit_fallback_allow
if not exist "%RUDEX_UD%\agy_studio_tool_policy.flag" goto emit_fallback_allow
findstr /I /C:"readonly" "%RUDEX_UD%\agy_studio_tool_policy.flag" >nul 2>&1
if not errorlevel 1 (
  echo {"decision":"deny","reason":"[Rudex] Hook runtime unavailable while readonly safety policy is active."}
  exit /b 0
)
findstr /I /C:"cautious" "%RUDEX_UD%\agy_studio_tool_policy.flag" >nul 2>&1
if not errorlevel 1 (
  echo {"decision":"force_ask","reason":"[Rudex] Hook runtime unavailable while cautious safety policy is active."}
  exit /b 0
)
:emit_fallback_allow
echo {"decision":"allow"}
exit /b 0
:emit_fallback_empty
echo {}
exit /b 0
