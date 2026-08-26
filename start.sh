#!/usr/bin/env bash
# Start OpenrouterVideoGenUI: API server + web dev server
set -euo pipefail
cd "$(dirname "$0")"

if [[ ! -f .env ]]; then
  echo "[start] Missing .env at repo root. Copy .env.example to .env and set OPENROUTER_API_KEY first." >&2
  exit 1
fi

if [[ ! -d server/node_modules ]]; then
  echo "[start] Installing server dependencies..."
  (cd server && npm install)
fi
if [[ ! -d web/node_modules ]]; then
  echo "[start] Installing web dependencies..."
  (cd web && npm install)
fi

cleanup() {
  echo
  echo "[start] Stopping..."
  kill 0 2>/dev/null
}
trap cleanup EXIT INT TERM

echo "[start] Starting API server on http://127.0.0.1:8790 ..."
(cd server && npm run dev) &
SERVER_PID=$!

sleep 2
echo "[start] Starting web UI on http://127.0.0.1:5174 ..."
(cd web && npm run dev) &
WEB_PID=$!

sleep 3
echo "[start] Open http://127.0.0.1:5174  (Ctrl+C stops both)"
URL="http://127.0.0.1:5174"
( command -v open >/dev/null && open "$URL" ) || ( command -v xdg-open >/dev/null && xdg-open "$URL" ) || true

wait
