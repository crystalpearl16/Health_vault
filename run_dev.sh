#!/usr/bin/env bash
# Runs HealthVault backend + frontend as detached persistent daemons
# Logs: /tmp/healthvault_backend.log and /tmp/healthvault_frontend.log

set -e
export PATH="$HOME/.local/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

PYTHON_BIN="$(command -v python3.12 || command -v /opt/homebrew/bin/python3.12 || command -v python3)"
if [ ! -d "$PROJECT_DIR/backend/venv" ]; then
  echo "Setting up backend venv ($PYTHON_BIN)..."
  "$PYTHON_BIN" -m venv "$PROJECT_DIR/backend/venv"
  "$PROJECT_DIR/backend/venv/bin/pip" install -r "$PROJECT_DIR/backend/requirements.txt"
fi

if [ ! -d "$PROJECT_DIR/frontend/node_modules" ]; then
  echo "Installing frontend dependencies..."
  (cd "$PROJECT_DIR/frontend" && npm install)
fi

echo "Starting backend..."
nohup "$PROJECT_DIR/backend/venv/bin/uvicorn" main:app --app-dir "$PROJECT_DIR/backend" --host 127.0.0.1 --port 8000 \
  > /tmp/healthvault_backend.log 2>&1 &
echo "Backend PID: $!"

sleep 2

echo "Starting frontend..."
cd "$PROJECT_DIR/frontend"
nohup npm run dev -- --host \
  > /tmp/healthvault_frontend.log 2>&1 &
echo "Frontend PID: $!"

sleep 3
LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
echo ""
echo "=== Port check ==="
lsof -iTCP:8000 -sTCP:LISTEN -P 2>/dev/null | tail -1
lsof -iTCP:3000 -sTCP:LISTEN -P 2>/dev/null | tail -1
echo ""
echo "Mac   → http://localhost:3000"
if [ -n "$LAN_IP" ]; then
  echo "Phone → http://$LAN_IP:3000"
fi
