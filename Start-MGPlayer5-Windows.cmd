@echo off
setlocal
if defined MGPLAYER5_NODE if exist "%MGPLAYER5_NODE%" goto dedicated
where node.exe >nul 2>nul
if errorlevel 1 (
  echo MGPlayer5 for Windows needs Node.js 22 or later.
  echo Install Node.js or use index.html for offline NES and CHIP-8.
  pause
  exit /b 1
)
node.exe "%~dp0mgplayer5-windows.cjs"
exit /b %ERRORLEVEL%

:dedicated
"%MGPLAYER5_NODE%" "%~dp0mgplayer5-windows.cjs"
exit /b %ERRORLEVEL%
