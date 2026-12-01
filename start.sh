#!/usr/bin/env bash
set -e
export PATH="$HOME/.local/node/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"

PROJECT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"

echo "=========================================================="
echo " Starting HealthVault — Localhost + Phone LAN Sync"
echo "=========================================================="

if ! command -v node >/dev/null 2>&1 || ! command -v npm >/dev/null 2>&1; then
    echo "Error: Node.js and npm are required to run the frontend."
    echo "Install via Homebrew: brew install node"
    exit 1
fi

# Start backend in background
cd "$PROJECT_DIR/backend"
PYTHON_BIN="$(command -v python3.12 || command -v /opt/homebrew/bin/python3.12 || command -v python3)"
if [ ! -d "venv" ]; then
    echo "Creating Python virtual environment ($PYTHON_BIN)..."
    "$PYTHON_BIN" -m venv venv
    ./venv/bin/pip install -r requirements.txt
fi

echo "[1/2] Launching FastAPI Backend on http://127.0.0.1:8000..."
./venv/bin/uvicorn main:app --app-dir "$PROJECT_DIR/backend" --host 127.0.0.1 --port 8000 &
BACKEND_PID=$!

trap "kill $BACKEND_PID 2>/dev/null || true" EXIT

# Start frontend
cd "$PROJECT_DIR/frontend"
if [ ! -d "node_modules" ]; then
    echo "Installing frontend dependencies..."
    npm install
fi

LAN_IP="$(ipconfig getifaddr en0 2>/dev/null || ipconfig getifaddr en1 2>/dev/null || true)"
echo "[2/2] Launching Vite Frontend..."
echo "  Mac:   http://localhost:3000"
if [ -n "$LAN_IP" ]; then
    echo "  Phone: http://$LAN_IP:3000"
fi
echo ""
npm run dev -- --host
