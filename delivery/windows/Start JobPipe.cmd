@echo off
setlocal
cd /d "%~dp0"
set "PIPELINE_DIR=%CD%"
set "PATH=%CD%\runtime;%PATH%"
"%CD%\runtime\node.exe" scripts\jobpipe.ts launch --open
set "RC=%ERRORLEVEL%"
if not "%RC%"=="0" pause
exit /b %RC%
