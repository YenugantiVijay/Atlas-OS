@echo off
setlocal
cd /d "%~dp0"
echo [INFO] Building the PRIVATE PRODUCTION owner console.
echo [INFO] This manages real client approvals. Staging remains available through preview-tool.cmd owner.
call npm run build:owner
if errorlevel 1 goto failed
echo [INFO] Opening http://127.0.0.1:5279/owner/ on this computer only.
node node_modules\vite\bin\vite.js preview --host 127.0.0.1 --port 5279 --strictPort --outDir dist-owner --open /owner/
exit /b %errorlevel%
:failed
echo [ERROR] The production owner build failed. No console was opened.
pause
exit /b 1
