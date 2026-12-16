@echo off
setlocal DisableDelayedExpansion
title Agy Powertools - Updating Plugin
echo Updating Agy Powertools...
set "WORKER=%~dp0update-worker.mjs"
set "PLAN=%~1"
if "%PLAN%"=="" for %%I in ("%~dp0..\..\plan.json") do set "PLAN=%%~fI"
if not exist "%PLAN%" exit /b 2
for %%I in ("%PLAN%") do set "RUNTIME_FILE=%%~dpIworker-runtime.txt"
set "PREFERRED="
if exist "%RUNTIME_FILE%" set /p "PREFERRED="<"%RUNTIME_FILE%"
for %%I in ("%~dp0..\..\..\..\update-worker.log") do set "LOG=%%~fI"
set "NODE_OPTIONS="
set "ELECTRON_RUN_AS_NODE=1"
set "NODE_USE_ENV_PROXY=0"
set "AGY_UPDATE_FROM_CMD=1"
cd /d "%TEMP%" 2>nul

call :run_runtime "%PLAN%"
if errorlevel 1 if exist "%PLAN%" (
  set "AGY_UPDATE_FROM_CMD="
  call :run_runtime "%PLAN%" --recover
)
exit /b 0

:run_runtime
if defined PREFERRED if exist "%PREFERRED%" (
  rem A GUI runtime can exit 0 without running JavaScript. Only the bootstrap
  rem returns 73 after the supervisor has acknowledged the handoff.
  set "AGY_UPDATE_PREFERRED=1"
  "%PREFERRED%" "%WORKER%" %1 %2 2>>"%LOG%"
  if errorlevel 73 if not errorlevel 74 exit /b 0
  set "AGY_UPDATE_PREFERRED="
  if not exist "%PLAN%" exit /b 0
)
where node.exe >nul 2>&1
if not errorlevel 1 (
  node.exe "%WORKER%" %1 %2 2>>"%LOG%"
  if not errorlevel 1 exit /b 0
  if not exist "%PLAN%" exit /b 0
)
if exist "%ProgramFiles%\nodejs\node.exe" (
  "%ProgramFiles%\nodejs\node.exe" "%WORKER%" %1 %2 2>>"%LOG%"
  if not errorlevel 1 exit /b 0
  if not exist "%PLAN%" exit /b 0
)
if exist "%APPDATA%\Antigravity\bin\agy-node.exe" (
  "%APPDATA%\Antigravity\bin\agy-node.exe" "%WORKER%" %1 %2 2>>"%LOG%"
  if not errorlevel 1 exit /b 0
  if not exist "%PLAN%" exit /b 0
)
if exist "%APPDATA%\Antigravity\bin\agy-node.cmd" (
  call "%APPDATA%\Antigravity\bin\agy-node.cmd" "%WORKER%" %1 %2 2>>"%LOG%"
  if not errorlevel 1 exit /b 0
  if not exist "%PLAN%" exit /b 0
)
if exist "%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe" (
  "%LOCALAPPDATA%\Programs\antigravity\Antigravity.exe" "%WORKER%" %1 %2 2>>"%LOG%"
  if not errorlevel 1 exit /b 0
  if not exist "%PLAN%" exit /b 0
)
if exist "%ProgramFiles%\Antigravity\Antigravity.exe" (
  "%ProgramFiles%\Antigravity\Antigravity.exe" "%WORKER%" %1 %2 2>>"%LOG%"
  if not errorlevel 1 exit /b 0
  if not exist "%PLAN%" exit /b 0
)
if exist "%ProgramFiles(x86)%\Antigravity\Antigravity.exe" (
  "%ProgramFiles(x86)%\Antigravity\Antigravity.exe" "%WORKER%" %1 %2 2>>"%LOG%"
  exit /b %ERRORLEVEL%
)
exit /b 1
