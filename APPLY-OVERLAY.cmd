@echo off
if "%~1"=="" (
  echo Drag the Find-A-Place-Booking repository folder onto this file, or run APPLY-OVERLAY.cmd "C:\path\to\Find-A-Place-Booking".
  pause
  exit /b 1
)
py -3 "%~dp0apply-overlay.py" "%~1"
if errorlevel 1 pause
