@echo off
chcp 65001 >nul
title AxForge - voice server on Cloudflare (free)
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0deploy.ps1"
echo.
pause
