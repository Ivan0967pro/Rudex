@echo off
setlocal DisableDelayedExpansion
chcp 65001 >nul 2>&1
set "SCRIPT_DIR=%~dp0"
set "SERVER_JS=%SCRIPT_DIR%rudex-phone.js"

if not exist "%SERVER_JS%" (
  echo [rudex-phone] Missing server script: "%SERVER_JS%" 1>&2
  exit /b 1
)

set "NODE_BIN="
for /f "delims=" %%I in ('where node.exe 2^>nul') do call :check_node "%%~fI"
if not defined NODE_BIN for /f "delims=" %%I in ('where node 2^>nul') do call :check_node "%%~fI"
if not defined NODE_BIN call :check_node "%ProgramFiles%\nodejs\node.exe"
if not defined NODE_BIN call :check_node "%LOCALAPPDATA%\Programs\nodejs\node.exe"
if not defined NODE_BIN if defined NVM_SYMLINK call :check_node "%NVM_SYMLINK%\node.exe"
if not defined NODE_BIN if defined VOLTA_HOME call :check_node "%VOLTA_HOME%\bin\node.exe"
if not defined NODE_BIN if defined VOLTA_HOME call :check_node "%VOLTA_HOME%\node.exe"
if not defined NODE_BIN call :check_node "%LOCALAPPDATA%\Volta\bin\node.exe"
if not defined NODE_BIN call :check_node "%USERPROFILE%\scoop\shims\node.exe"
if defined NODE_BIN goto run_node

set "AGY_EXE="
if exist "%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe" set "AGY_EXE=%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%LOCALAPPDATA%\Programs\Google Antigravity\Antigravity.exe" set "AGY_EXE=%LOCALAPPDATA%\Programs\Google Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%LOCALAPPDATA%\Antigravity\Antigravity.exe" set "AGY_EXE=%LOCALAPPDATA%\Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles%\Antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles%\Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles%\Google Antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles%\Google Antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles%\antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles%\antigravity\Antigravity.exe"
if not defined AGY_EXE if exist "%ProgramFiles(x86)%\Antigravity\Antigravity.exe" set "AGY_EXE=%ProgramFiles(x86)%\Antigravity\Antigravity.exe"

if not defined AGY_EXE (
  echo [rudex-phone] No Node.js ^>= 18 or Antigravity runtime found. 1>&2
  exit /b 1
)

set "ELECTRON_RUN_AS_NODE=1"
set "ELECTRON_NO_ASAR=1"
"%AGY_EXE%" "%SERVER_JS%" %*
exit /b %errorlevel%

:check_node
if defined NODE_BIN exit /b 0
set "CAND=%~1"
if not defined CAND exit /b 0
if not exist "%CAND%" exit /b 0
set "CAND_VER="
set "CAND_EXT="
for %%E in ("%CAND%") do set "CAND_EXT=%%~xE"
if /I "%CAND_EXT%"==".exe" goto check_node_exe
if /I "%CAND_EXT%"==".cmd" goto check_node_call
if /I "%CAND_EXT%"==".bat" goto check_node_call
exit /b 0

:check_node_exe
for /f "tokens=1 delims=." %%V in ('""%CAND%" -v 2^>nul"') do if not defined CAND_VER set "CAND_VER=%%V"
goto check_node_parse

:check_node_call
for /f "tokens=1 delims=." %%V in ('call "%CAND%" -v 2^>nul') do if not defined CAND_VER set "CAND_VER=%%V"

:check_node_parse
if not defined CAND_VER exit /b 0
if /I "%CAND_VER:~0,1%"=="v" set "CAND_VER=%CAND_VER:~1%"
if not defined CAND_VER exit /b 0
for /f "delims=0123456789" %%X in ("%CAND_VER%") do exit /b 0
if %CAND_VER% GEQ 18 set "NODE_BIN=%CAND%"
exit /b 0

:run_node
for %%E in ("%NODE_BIN%") do set "NODE_EXT=%%~xE"
if /I "%NODE_EXT%"==".cmd" goto run_node_call
if /I "%NODE_EXT%"==".bat" goto run_node_call
"%NODE_BIN%" "%SERVER_JS%" %*
exit /b %errorlevel%

:run_node_call
call "%NODE_BIN%" "%SERVER_JS%" %*
exit /b %errorlevel%
