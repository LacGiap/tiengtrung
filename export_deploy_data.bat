@echo off
setlocal
set "PROJECT=%~dp0"
set "BE=%PROJECT%backend"

echo ======================================================
echo Export Full DB + Videos for https://koala.chat4all.vn/
echo ======================================================
"%BE%\.venv\Scripts\python.exe" "%BE%\scripts\export_vps_bundle.py"
if errorlevel 1 (
  echo [ERROR] Export that bai!
  pause
  exit /b 1
)
echo.
echo [OK] Da xuat xong thu muc deploy_bundle\ (db_full.sql + videos\).
echo Xem huong dan day len VPS trong file DEPLOY_KOALA_VPS.md
pause
