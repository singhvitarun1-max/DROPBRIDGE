@echo off
REM Double-click entry point for local mode.
REM
REM -ExecutionPolicy Bypass applies to this process only; it does not change
REM any machine setting. Without it the default Windows policy refuses to run
REM an unsigned local script.

title DropBridge
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0scripts\start-local.ps1"

REM Keeps the window open if the script exits with an error, so the reason
REM does not vanish before it can be read.
if errorlevel 1 pause
