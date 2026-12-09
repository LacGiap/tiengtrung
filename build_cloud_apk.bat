@echo off
setlocal
set "PROJECT=%~dp0"
set "FE=%PROJECT%frontend"
set "APK_SOURCE=%FE%\android\app\build\outputs\apk\debug\app-debug.apk"
set "APK_TARGET=%FE%\public\downloads\chinese-learning-ai.apk"

set "CLOUD_URL=%~1"
if "%CLOUD_URL%"=="" (
  echo ======================================================
  echo Build Android Cloud APK - ChineseLearningAI (4G/5G/Any Wi-Fi)
  echo ======================================================
  echo Nhap link HTTPS Cloud cua ban (VD: https://chinese-learning-ai.onrender.com)
  set /p "CLOUD_URL=Cloud URL: "
)
if "%CLOUD_URL%"=="" (
  echo [ERROR] Ban chua nhap link HTTPS Cloud.
  pause
  exit /b 1
)

set "VITE_API_URL=%CLOUD_URL%"
echo.
echo [INFO] Building Cloud APK pointing to: %VITE_API_URL%
echo.

call :configure_toolchain
if errorlevel 1 (
  pause
  exit /b 1
)
echo Using JDK at %JAVA_HOME% and Android SDK at %ANDROID_HOME%
echo.

pushd "%FE%"
call npm run build
if errorlevel 1 goto :failed

call npx cap sync android
if errorlevel 1 goto :failed

call android\gradlew.bat -p android assembleDebug --no-daemon
if errorlevel 1 goto :failed

if not exist "public\downloads" mkdir "public\downloads"
copy /Y "%APK_SOURCE%" "%APK_TARGET%" >nul
if errorlevel 1 goto :failed

echo.
echo ======================================================
echo [OK] Cloud APK ready: %APK_TARGET%
echo May chu Cloud co dinh: %VITE_API_URL%
echo Cai file nay len dien thoai Android -> dung 4G/5G/Wi-Fi bat ky 24/7!
echo ======================================================
popd
pause
exit /b 0

:failed
echo.
echo [ERROR] Build Cloud APK that bai.
popd
pause
exit /b 1

:configure_toolchain
if not defined JAVA_HOME if exist "%LOCALAPPDATA%\Temp\temurin-21-jdk" (
  for /d %%D in ("%LOCALAPPDATA%\Temp\temurin-21-jdk\jdk-*") do (
    if not defined JAVA_HOME if exist "%%~D\bin\javac.exe" set "JAVA_HOME=%%~D"
  )
)
if not defined JAVA_HOME if exist "%LOCALAPPDATA%\Temp\clai-gradle-home" set "GRADLE_USER_HOME=%LOCALAPPDATA%\Temp\clai-gradle-home"
if not defined JAVA_HOME for %%J in ("D:\adr\jbr" "%ProgramFiles%\Android\Android Studio\jbr" "%ProgramFiles%\Java\jdk*" "%ProgramFiles%\Eclipse Adoptium\jdk-*") do (
  if not defined JAVA_HOME if exist "%%~J\bin\javac.exe" set "JAVA_HOME=%%~J"
)
if not defined JAVA_HOME (
  echo [ERROR] Khong tim thay JDK 17+.
  exit /b 1
)
set "PATH=%JAVA_HOME%\bin;%PATH%"
if not defined ANDROID_HOME if exist "%LOCALAPPDATA%\Android\Sdk" set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
if not defined ANDROID_HOME (
  echo [ERROR] Khong tim thay Android SDK.
  exit /b 1
)
set "ANDROID_SDK_ROOT=%ANDROID_HOME%"
exit /b 0
