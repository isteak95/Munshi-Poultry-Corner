@echo off
:: Batch script to start MongoDB service as Administrator
net session >nul 2>&1
if %errorLevel% neq 0 (
    echo Requesting administrative privileges...
    powershell -Command "Start-Process cmd -ArgumentList '/c net start MongoDB && echo. && echo MongoDB started successfully! && pause' -Verb RunAs"
    exit /b
)

net start MongoDB
echo.
echo MongoDB service is now running!
pause

