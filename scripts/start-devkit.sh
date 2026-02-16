#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEVKIT_DIR="${HARVEY_DEVKIT_DIR:-$ROOT_DIR/../Harvey-DevKit}"
STATE_DIR="${HARVEY_STATE_DIR:-/tmp/harvey-mvp}"
LOG_FILE="$STATE_DIR/devkit.log"
PID_FILE="$STATE_DIR/devkit.pid"

mkdir -p "$STATE_DIR"

if lsof -nP -iTCP:3000 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "[start-devkit] port 3000 already in use, reusing running process"
  curl --noproxy '*' -sS --max-time 3 http://localhost:3000/api/health || true
  exit 0
fi

echo "[start-devkit] starting in $DEVKIT_DIR"
cd "$DEVKIT_DIR"
nohup pnpm dev >"$LOG_FILE" 2>&1 &
echo $! >"$PID_FILE"

for _ in $(seq 1 120); do
  if curl --noproxy '*' -sS --max-time 2 http://localhost:3000/api/health >/dev/null 2>&1; then
    echo "[start-devkit] ready: http://localhost:3000"
    curl --noproxy '*' -sS http://localhost:3000/api/health
    exit 0
  fi
  sleep 1
done

echo "[start-devkit] failed to start in time. log: $LOG_FILE" >&2
exit 1

