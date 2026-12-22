@echo off
rem XR Build PC checks (docs/pc-checks.md). Double-click for a menu, or run: pc-checks.cmd <check> [options].
rem It runs pc-checks.mjs beside this file with Node.js, which XR Build already needs. Its log is written beside it too.
setlocal
title XR Build PC checks
set "PC_CHECKS_NODE="
for /f "delims=" %%n in ('where node 2^>nul') do if not defined PC_CHECKS_NODE set "PC_CHECKS_NODE=%%n"
if not defined PC_CHECKS_NODE if exist "%ProgramFiles%\nodejs\node.exe" set "PC_CHECKS_NODE=%ProgramFiles%\nodejs\node.exe"
if not defined PC_CHECKS_NODE if exist "%LOCALAPPDATA%\Programs\nodejs\node.exe" set "PC_CHECKS_NODE=%LOCALAPPDATA%\Programs\nodejs\node.exe"
if not defined PC_CHECKS_NODE (
  echo Node.js was not found. XR Build needs Node.js 22 or newer: install it, then run this again.
  > "%~dp0pc-check-no-node.txt" echo XR Build PC checks stopped: Node.js was not found on this PC.
  set "PC_CHECKS_CODE=1"
  goto done
)
"%PC_CHECKS_NODE%" "%~dp0pc-checks.mjs" %*
set "PC_CHECKS_CODE=%errorlevel%"
:done
if not "%XRB_PC_CHECKS_UNATTENDED%"=="1" (
  echo.
  pause
)
exit /b %PC_CHECKS_CODE%
