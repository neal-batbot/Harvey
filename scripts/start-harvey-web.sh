#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE_DIR="${HARVEY_STATE_DIR:-/tmp/harvey-mvp}"
LOG_FILE="$STATE_DIR/harvey-web.log"
PID_FILE="$STATE_DIR/harvey-web.pid"

mkdir -p "$STATE_DIR"

if lsof -nP -iTCP:8787 -sTCP:LISTEN >/dev/null 2>&1; then
  echo "[start-harvey-web] port 8787 already running, reusing process"
  curl --noproxy '*' -sS --max-time 3 http://localhost:8787/health || true
  exit 0
fi

cd "$ROOT_DIR"

export HARVEY_DEVKIT_BASE_URL="${HARVEY_DEVKIT_BASE_URL:-http://localhost:3000}"
export HARVEY_INTERNAL_API_KEY="${HARVEY_INTERNAL_API_KEY:-dev-internal-key}"
export HARVEY_DEVKIT_USER_ID="${HARVEY_DEVKIT_USER_ID:-dev-user-001}"
export HARVEY_CREDIT_CHECK="${HARVEY_CREDIT_CHECK:-true}"
export API_TIMEOUT_MS="${API_TIMEOUT_MS:-3000000}"
export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC="${CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:-1}"

if [[ -z "${ANTHROPIC_AUTH_TOKEN:-}" ]]; then
  echo "[start-harvey-web] warning: ANTHROPIC_AUTH_TOKEN is empty, chat requests may fail"
fi
if [[ -z "${ANTHROPIC_BASE_URL:-}" ]]; then
  echo "[start-harvey-web] warning: ANTHROPIC_BASE_URL is empty, default provider endpoint will be used"
fi

echo "[start-harvey-web] starting 8787 API/web view (core dev mode)"
nohup bun run harvey:api:core:dev >"$LOG_FILE" 2>&1 &
echo $! >"$PID_FILE"

for _ in $(seq 1 120); do
  if curl --noproxy '*' -sS --max-time 2 http://localhost:8787/health >/dev/null 2>&1; then
    echo "[start-harvey-web] ready: http://localhost:8787"
    curl --noproxy '*' -sS http://localhost:8787/health
    exit 0
  fi
  sleep 1
done

echo "[start-harvey-web] failed to start in time. log: $LOG_FILE" >&2
exit 1
