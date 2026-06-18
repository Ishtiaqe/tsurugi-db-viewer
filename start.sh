#!/usr/bin/env bash
# Start Tsurugi Manager — backend + frontend

set -e

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# Check for required tools
command -v uv   >/dev/null 2>&1 || { echo "ERROR: 'uv' not found. Install from https://docs.astral.sh/uv/"; exit 1; }
command -v node >/dev/null 2>&1 || { echo "ERROR: 'node' not found. Install from https://nodejs.org/"; exit 1; }

# Install frontend dependencies if needed
if [ ! -d "ui/node_modules" ]; then
  echo "Installing frontend dependencies..."
  (cd ui && npm install)
fi

# Kill any previous instances on the same ports
lsof -ti:8000 | xargs kill -9 2>/dev/null || true
lsof -ti:5173 | xargs kill -9 2>/dev/null || true

echo "Starting backend  → http://localhost:8000"
uv run uvicorn server:app --port 8000 --log-level warning &
BACKEND_PID=$!

echo "Starting frontend → http://localhost:5173"
(cd ui && npm run dev -- --host 0.0.0.0) &
FRONTEND_PID=$!

echo ""
echo "  Open http://localhost:5173 in your browser"
echo "  Press Ctrl+C to stop both servers"
echo ""

# Forward Ctrl+C to both children
cleanup() {
  echo "Stopping…"
  kill "$BACKEND_PID"  2>/dev/null
  kill "$FRONTEND_PID" 2>/dev/null
  exit 0
}
trap cleanup INT TERM

wait
