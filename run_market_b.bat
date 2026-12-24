@echo off
title Market^(Desktop^)
cd /d "%~dp0"
if not exist market-b\prepare.mjs (
  echo Extract the whole ZIP first: right-click it, choose Extract All, then start this file in the new folder.
  pause
  exit /b 1
)
where node >nul 2>nul
if errorlevel 1 (
  echo Market^(Desktop^) needs Node.js. Get the LTS version from https://nodejs.org, then start this file again.
  pause
  exit /b 1
)
node market-b\prepare.mjs
if errorlevel 1 (
  pause
  exit /b 1
)
set "MARKET_B_AGAIN="
:start
node --disable-warning=ExperimentalWarning market-b\server\index.mjs %MARKET_B_AGAIN%
if %errorlevel% equ 70 (
  echo Market^(Desktop^) stopped because of an error. Starting it again.
  timeout /t 5 /nobreak >nul
  set "MARKET_B_AGAIN=--again"
  goto start
)
if errorlevel 1 pause
