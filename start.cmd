@echo off
rem Starts the app on Windows, from any directory or by a double click.
rem PowerShell refuses to run npm, which is a script there, so this runs Node
rem through mise, which needs no change to the user's settings.
setlocal
cd /d "%~dp0"
where mise >nul 2>nul
if errorlevel 1 goto missing
call mise exec -- node app/server.ts
set "code=%errorlevel%"
rem This is the code of a program that Ctrl-C stopped, so there is no reason to read.
rem mise passes on only its last 8 bits, which are 58.
if "%code%"=="-1073741510" exit /b %code%
if "%code%"=="58" exit /b %code%
rem A window that a double click opened would close before anyone read the reason.
if not "%code%"=="0" pause
exit /b %code%

:missing
echo nntp2 needs mise, which runs Node, and it was not found.
echo Run  install\install.cmd  in this folder, then open a new window and try again:
echo   %~dp0
pause
exit /b 1
