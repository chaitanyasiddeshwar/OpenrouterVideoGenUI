@echo off
rem Start OpenrouterVideoGenUI: API server + web dev server
setlocal
cd /d "%~dp0"

if not exist ".env" (
  echo [start] Missing .env at repo root. Copy .env.example to .env and set OPENROUTER_API_KEY first.
  pause & exit /b 1
)

if not exist "server\node_modules" (
  echo [start] Installing server dependencies...
  pushd server && call npm install && popd
)
if not exist "web\node_modules" (
  echo [start] Installing web dependencies...
  pushd web && call npm install && popd
)

echo [start] Launching API server on http://127.0.0.1:8790 ...
start "OR-Video server" cmd /k "cd /d %~dp0server && npm run dev"

echo [start] Launching web UI on http://127.0.0.1:5174 ...
timeout /t 2 /nobreak >nul
start "OR-Video web" cmd /k "cd /d %~dp0web && npm run dev"

timeout /t 3 /nobreak >nul
start "" http://127.0.0.1:5174

echo [start] Both processes launched in separate windows. Close them to stop.
endlocal
