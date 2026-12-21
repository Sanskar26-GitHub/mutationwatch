@echo off
setlocal
cd /d "D:\mutationwatch" || exit /b 1
set MW_VIEW_PORT=4180
echo Open http://127.0.0.1:4180 in Chrome after the viewer starts
node "%~dp0server.mjs"
pause
