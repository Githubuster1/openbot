@echo off
title OpenBot computer agent
echo OpenBot computer agent - lets your bots use THIS machine (VM, sandbox, spare PC).
echo.
set /p HUB=Hub PC address (e.g. 192.168.1.20, or "auto" inside VirtualBox NAT / Windows Sandbox): 
set /p CODE=Pairing code (OpenBot ^> Settings): 
set /p NAME=Name for this computer (e.g. Bot VM): 
if /i "%HUB%"=="auto" (set URL=auto) else (set URL=ws://%HUB%:47821)
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0..\desktop\helpers\pc-helper.ps1" -HubUrl %URL% -Code %CODE% -Name "%NAME%" 2>nul || powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0pc-helper.ps1" -HubUrl %URL% -Code %CODE% -Name "%NAME%"
pause
