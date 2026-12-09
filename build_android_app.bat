@echo off
setlocal
set "PROJECT=%~dp0"
set "FE=%PROJECT%frontend"
set "APK_SOURCE=%FE%\android\app\build\outputs\apk\debug\app-debug.apk"
set "APK_TARGET=%FE%\public\downloads\chinese-learning-ai.apk"

echo ======================================================
echo Build Android APK - ChineseLearningAI
echo ======================================================
echo Phone and computer must use the same Wi-Fi network.
echo JDK 17 or newer and an Android SDK are required.
echo.

call :configure_toolchain
if errorlevel 1 (
  pause
  exit /b 1
)
echo Using JDK %JAVA_MAJOR% and Android SDK at %ANDROID_HOME%
echo.

if not exist "%FE%\package.json" (
  echo [ERROR] Khong tim thay frontend\package.json
  pause
  exit /b 1
)

pushd "%FE%"
call npm run build
if errorlevel 1 goto :failed

if not exist "android\app\build.gradle" (
  call npx cap add android
  if errorlevel 1 goto :failed
)

call npx cap sync android
if errorlevel 1 goto :failed

call android\gradlew.bat -p android assembleDebug
if errorlevel 1 goto :failed

if not exist "public\downloads" mkdir "public\downloads"
copy /Y "%APK_SOURCE%" "%APK_TARGET%" >nul
if errorlevel 1 goto :failed

echo.
echo [OK] APK: %APK_TARGET%
echo QR endpoint: http://COMPUTER_LAN_IP:8000/mobile-app/download.apk
echo Start the backend with start_chinese_learning_ai.bat, then scan the QR in the website.
popd
pause
exit /b 0

:failed
echo.
echo [ERROR] Build APK that bai. Kiem tra Android Studio, Android SDK va thong bao loi o tren.
popd
pause
exit /b 1

:configure_toolchain
rem Prefer Android Studio's bundled JBR when it is installed.
set "ANDROID_STUDIO_JDK="
for %%J in ("D:\adr\jbr" "%ProgramFiles%\Android\Android Studio\jbr" "%ProgramFiles%\Android Studio\jbr" "%LOCALAPPDATA%\Programs\Android Studio\jbr") do (
  if not defined ANDROID_STUDIO_JDK if exist "%%~J\bin\javac.exe" set "ANDROID_STUDIO_JDK=%%~J"
)
if defined ANDROID_STUDIO_JDK set "JAVA_HOME=%ANDROID_STUDIO_JDK%"

rem If JAVA_HOME points at a JRE, look for a locally installed JDK.
if defined JAVA_HOME if not exist "%JAVA_HOME%\bin\javac.exe" set "JAVA_HOME="
if not defined JAVA_HOME for %%J in ("%ProgramFiles%\Java\jdk*" "%ProgramFiles%\Eclipse Adoptium\jdk-*" "%LOCALAPPDATA%\Programs\Eclipse Adoptium\jdk-*") do (
  if not defined JAVA_HOME if exist "%%~J\bin\javac.exe" set "JAVA_HOME=%%~J"
)
if defined JAVA_HOME set "PATH=%JAVA_HOME%\bin;%PATH%"

where javac.exe >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Khong tim thay JDK. Hay cai JDK 17+ hoac Android Studio.
  exit /b 1
)
set "JAVA_VERSION="
for /f "tokens=3" %%V in ('java -version 2^>^&1 ^| findstr /i "version"') do if not defined JAVA_VERSION set "JAVA_VERSION=%%~V"
if not defined JAVA_VERSION (
  echo [ERROR] Khong doc duoc phien ban Java.
  exit /b 1
)
set "JAVA_MAJOR="
for /f "tokens=1,2 delims=." %%A in ("%JAVA_VERSION%") do (
  set "JAVA_MAJOR=%%A"
  if "%%A"=="1" set "JAVA_MAJOR=%%B"
)
if not defined JAVA_MAJOR (
  echo [ERROR] Khong doc duoc phien ban Java.
  exit /b 1
)
if %JAVA_MAJOR% LSS 17 (
  echo [ERROR] JDK hien tai la Java %JAVA_MAJOR%; Android build can JDK 17 tro len.
  exit /b 1
)

if not defined ANDROID_HOME if defined ANDROID_SDK_ROOT set "ANDROID_HOME=%ANDROID_SDK_ROOT%"
if not defined ANDROID_HOME if defined LOCALAPPDATA if exist "%LOCALAPPDATA%\Android\Sdk" set "ANDROID_HOME=%LOCALAPPDATA%\Android\Sdk"
if not defined ANDROID_HOME (
  echo [ERROR] Khong tim thay Android SDK. Hay cai Android Studio va SDK.
  exit /b 1
)
set "ANDROID_SDK_ROOT=%ANDROID_HOME%"
exit /b 0
