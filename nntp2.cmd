@echo off
rem The nntp2 command on Windows, such as:  .\nntp2.cmd identity show
rem It stays in the directory it was called from, because a file that the user
rem names, such as an image, is looked for there. So it tells mise which Node
rem to run, the one in mise.toml, which mise would not find from there.
setlocal
where mise >nul 2>nul
if errorlevel 1 goto missing
set "node="
for /f "usebackq tokens=1,2 delims== " %%a in ("%~dp0mise.toml") do if "%%a"=="node" set "node=%%~b"
mise exec node@%node% -- node "%~dp0src\cli.ts" %*
exit /b %errorlevel%

:missing
echo nntp2 needs mise, which runs Node, and it was not found. 1>&2
echo Run  install\install.cmd  in this folder, then open a new window and try again: 1>&2
echo   %~dp0 1>&2
exit /b 1
