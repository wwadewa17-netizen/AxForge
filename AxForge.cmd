@echo off
chcp 65001 >nul
title AxForge
cd /d "%~dp0"
if not exist "%~dp0app\package.json" (
  echo [X] Please extract the ZIP file first, then run this file from the extracted folder.
  pause
  exit /b 1
)
:menu
cls
echo ===========================================
echo                 AxForge
echo ===========================================
echo.
echo   1^) Build a test copy              (portable folder "AxForge")
echo   2^) BIG update   - new version     (everyone gets the update screen)
echo   3^) Check what GitHub shows to users
echo   4^) SMALL update - no version      (games / texts: apps update by themselves)
echo   0^) Exit
echo.
set "c="
set /p c=Choose 1 / 2 / 3 / 4 :
if "%c%"=="1" set "m=build"
if "%c%"=="2" set "m=publish"
if "%c%"=="3" set "m=check"
if "%c%"=="4" set "m=small"
if "%c%"=="0" exit /b 0
if not defined m goto menu
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0tools.ps1" -Mode %m%
echo.
pause
set "m="
goto menu
