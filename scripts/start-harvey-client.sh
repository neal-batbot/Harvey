#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE_DIR="${HARVEY_STATE_DIR:-/tmp/harvey-mvp}"
LOG_FILE="$STATE_DIR/harvey-client.log"
PID_FILE="$STATE_DIR/harvey-client.pid"

mkdir -p "$STATE_DIR"

if lsof -nP -iTCP:5173 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "[start-harvey-client] renderer already running at http://localhost:5173"
  curl --noproxy '*' -sS -o /dev/null -w "[start-harvey-client] 5173 status=%{http_code}\n" http://localhost:5173 || true
  exit 0
fi

echo "[start-harvey-client] starting electron dev"
cd "$ROOT_DIR"
export VITE_TRPC_URL="${VITE_TRPC_URL:-/api/trpc}"
export VITE_USE_CORE_SERVICE="${VITE_USE_CORE_SERVICE:-true}"
export HARVEY_API_PORT="${HARVEY_API_PORT:-8787}"
export USE_CORE_SERVICE="${USE_CORE_SERVICE:-true}"
if [[ -z "${VITE_HARVEY_BACKEND_URL:-}" ]]; then
  export VITE_HARVEY_BACKEND_URL=""
fi
nohup bun run dev >"$LOG_FILE" 2>&1 &
echo $! >"$PID_FILE"

for _ in $(seq 1 120); do
  if curl --noproxy '*' -sS -o /dev/null --max-time 2 http://localhost:5173; then
    echo "[start-harvey-client] ready: http://localhost:5173"
    exit 0
  fi
  sleep 1
done

echo "[start-harvey-client] failed to start in time. log: $LOG_FILE" >&2
exit 1
