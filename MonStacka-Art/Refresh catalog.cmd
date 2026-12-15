@echo off
cd /d "%~dp0"
python catalog.py
if errorlevel 1 (
  pause
  exit /b 1
)
start "" "%~dp0index.html"
