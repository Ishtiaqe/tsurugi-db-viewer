@echo off
setlocal

set "SCRIPT_DIR=%~dp0"
cd /d "%SCRIPT_DIR%"

:: Check for uv
where uv >nul 2>&1
if errorlevel 1 (
    echo ERROR: 'uv' not found. Install from https://docs.astral.sh/uv/
    pause & exit /b 1
)

:: Check for node
where node >nul 2>&1
if errorlevel 1 (
    echo ERROR: 'node' not found. Install from https://nodejs.org/
    pause & exit /b 1
)

:: Install frontend deps if needed
if not exist "ui\node_modules" (
    echo Installing frontend dependencies...
    cd ui && npm install && cd ..
)

:: Kill previous instances (ignore errors)
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":8000 "') do taskkill /PID %%a /F >nul 2>&1
for /f "tokens=5" %%a in ('netstat -aon ^| findstr ":5173 "') do taskkill /PID %%a /F >nul 2>&1

echo Starting backend  -^> http://localhost:8000
start "Tsurugi Backend" /min cmd /c "uv run uvicorn server:app --port 8000"

echo Starting frontend -^> http://localhost:5173
start "Tsurugi Frontend" /min cmd /c "cd ui && npm run dev"

echo.
echo Open http://localhost:5173 in your browser
echo Close this window to stop the servers (or close the backend/frontend windows individually)
echo.
pause
