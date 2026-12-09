@echo off
cd /d "%~dp0"
where npm >nul 2>nul || (echo Please install Node.js 22 or later from nodejs.org & pause & exit /b 1)
call npm ci || (pause & exit /b 1)
call npm run build || (pause & exit /b 1)
start "" "%~dp0dist\index.html#frost"
echo Built offline HTML in dist\index.html
pause
