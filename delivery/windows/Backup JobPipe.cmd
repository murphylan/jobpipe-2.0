@echo off
setlocal
cd /d "%~dp0"
set "PIPELINE_DIR=%CD%"
set "PATH=%CD%\runtime;%PATH%"
"%CD%\runtime\node.exe" scripts\jobpipe.ts backup --prompt
set "RC=%ERRORLEVEL%"
pause
exit /b %RC%
