@echo off
cd /d "%~dp0"
set "PORT=8765"
where python >nul 2>nul
if errorlevel 1 (
  echo Python is required to open this page locally.
  echo Install Python 3, then run this file again.
  pause
  exit /b 1
)
start "" http://127.0.0.1:%PORT%/
python -m http.server %PORT% --bind 127.0.0.1
