@echo off
where node >nul 2>nul || (echo Install Node.js 22+ / Installez Node.js 22+ & pause & exit /b 1)
where gh >nul 2>nul || (echo Install GitHub CLI / Installez GitHub CLI & pause & exit /b 1)
gh auth token --hostname github.com >nul 2>nul
if errorlevel 1 gh auth login --hostname github.com --web
if errorlevel 1 (pause & exit /b 1)
node "%~dp0LibreHU-GitHub.mjs"
if errorlevel 1 pause
