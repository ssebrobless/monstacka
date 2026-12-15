@echo off
setlocal
cd /d "%~dp0"
set "BROWSER=chrome"
if not exist node_modules\.bin\vite.cmd (
  call npm ci --no-audit --no-fund
  if errorlevel 1 goto failed
)
call npm run lab
if not errorlevel 1 exit /b 0
:failed
echo If the lab is already running, open http://127.0.0.1:5197/lab.html in Chrome.
pause
exit /b 1
