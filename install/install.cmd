@echo off
rem Sets up everything nntp2 needs on Windows, by running install.ps1.
rem Windows refuses to run a .ps1 file until a setting is changed. This lifts
rem that for this one run and changes no setting.
setlocal
rem PowerShell 7 leaves its own modules here, which Windows PowerShell cannot load.
set "PSModulePath="
"%SystemRoot%\System32\WindowsPowerShell\v1.0\powershell.exe" -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
set "code=%errorlevel%"
rem install.ps1 ends with 2 when it has said what went wrong.
if not "%code%"=="1" exit /b %code%
echo.
echo The installer could not run. If it says above that running scripts is disabled,
echo the organization that looks after this computer does not allow them. Ask it, or
echo use a computer of your own.
exit /b 1
