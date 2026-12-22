@echo off
title Market_B
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Market_B needs Node.js. Get the LTS version from https://nodejs.org, then start this file again.
  pause
  exit /b 1
)
node market-b\prepare.mjs
if errorlevel 1 (
  pause
  exit /b 1
)
node --disable-warning=ExperimentalWarning market-b\server\index.mjs
if errorlevel 1 pause
