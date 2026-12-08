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
for /f "delims=" %%I in ('where node 2^>nul') do if not defined NODE_BIN set "NODE_BIN=%%~fI"
if defined NODE_BIN goto run_node

set "AGY_EXE="
if exist "%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe" set "AGY_EXE=%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%LOCALAPPDATA%\Programs\Antigravity\Antigravity.exe" set "AGY_EXE=%LOCALAPPDATA%\Programs\Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%LOCALAPPDATA%\Antigravity\Antigravity.exe" set "AGY_EXE=%LOCALAPPDATA%\Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles%\Antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles%\Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles%\antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles%\antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles(x86)%\Antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles(x86)%\Antigravity\Antigravity.exe"

if not defined AGY_EXE goto emit_fallback

set "ELECTRON_RUN_AS_NODE=1"
set "ELECTRON_NO_ASAR=1"
"%AGY_EXE%" "%HOOK_JS%" %*
if errorlevel 1 goto emit_fallback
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
if defined IS_PRETOOL (
  echo {"decision":"allow"}
) else (
  echo {}
)
exit /b 0
