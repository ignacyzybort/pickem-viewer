@echo off
rem Double-click on Windows: opens the drag-and-drop Pick'Em UI in your browser.
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is required. Install it from https://nodejs.org/ then run this again.
  pause
  exit /b 1
)
node ui.js
if errorlevel 1 pause
