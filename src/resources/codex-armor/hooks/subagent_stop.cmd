@echo off
chcp 65001 >nul 2>&1
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0armor_subagent_stop.ps1"
exit /b %ERRORLEVEL%