@echo off
setlocal

where node >nul 2>&1
if errorlevel 1 (
  if not exist "%ProgramFiles%\nodejs\node.exe" (
    if not exist "%LocalAppData%\Programs\nodejs\node.exe" (
      echo Node.js ^(v18+^) is not installed on Windows.
      echo.
      echo Install it in PowerShell / Command Prompt with:
      echo   winget install OpenJS.NodeJS.LTS
      echo or download it from https://nodejs.org
      echo.
      echo Then run this script again.
      pause
      exit /b 1
    )
  )
)

set "SCRIPT_DIR=%~dp0"
set "TARGET=%SCRIPT_DIR%start-server.vbs"
set "STARTUP=%APPDATA%\Microsoft\Windows\Start Menu\Programs\Startup"
set "SHORTCUT=%STARTUP%\1337-Profile-Hover-Server.lnk"

powershell -NoProfile -Command ^
  "$s = (New-Object -ComObject WScript.Shell).CreateShortcut('%SHORTCUT%');" ^
  "$s.TargetPath = 'wscript.exe';" ^
  "$s.Arguments = '\"%TARGET%\"';" ^
  "$s.WorkingDirectory = '%SCRIPT_DIR%';" ^
  "$s.Description = '1337 Discord Profile Hover local server';" ^
  "$s.Save()"

echo Installed Windows startup shortcut:
echo   %SHORTCUT%
echo.
echo Starting local server now...
wscript.exe "%TARGET%"
echo Done.
pause
