@echo off
setlocal
set "PROJECT=%~dp0"
set "BE=%PROJECT%backend"
set "FE=%PROJECT%frontend"

echo ======================================================
echo ChineseLearningAI V5 - Start from THIS project folder
 echo Backend : %BE%
echo Frontend: %FE%
echo ======================================================

if not exist "%BE%\app\main.py" (
  echo [ERROR] Khong tim thay backend\app\main.py
  pause
  exit /b 1
)
if not exist "%FE%\package.json" (
  echo [ERROR] Khong tim thay frontend\package.json
  pause
  exit /b 1
)
if not exist "%BE%\.venv\Scripts\python.exe" (
  echo [ERROR] Chua co backend\.venv trong thu muc hien tai.
  echo Hay mo backend bang Python environment dang su dung cho du an.
  echo KHONG tu dong chuyen ve D:\ChineseLearningAI cu.
  pause
  exit /b 1
)

echo.
echo [IMPORTANT] Hay tat cua so backend/frontend cu dang chiem cong 8000/5173.
start "ChineseLearningAI V5 Backend" /D "%BE%" "%BE%\.venv\Scripts\python.exe" -m uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
start "ChineseLearningAI V5 Frontend" /D "%FE%" cmd /k npm run dev -- --host 0.0.0.0
echo Open: http://localhost:5173/teacher/lessons
pause
