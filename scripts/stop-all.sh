#!/usr/bin/env bash
set -euo pipefail

STATE_DIR="${HARVEY_STATE_DIR:-/tmp/harvey-mvp}"

stop_by_pidfile() {
  local name="$1"
  local file="$2"
  if [[ -f "$file" ]]; then
    local pid
    pid="$(cat "$file" || true)"
    if [[ -n "${pid:-}" ]] && kill -0 "$pid" >/dev/null 2>&1; then
      echo "[stop-all] stopping $name pid=$pid"
      kill "$pid" >/dev/null 2>&1 || true
    fi
    rm -f "$file"
  fi
}

stop_by_pidfile "devkit" "$STATE_DIR/devkit.pid"
stop_by_pidfile "harvey-client" "$STATE_DIR/harvey-client.pid"
stop_by_pidfile "harvey-web" "$STATE_DIR/harvey-web.pid"

echo "[stop-all] done"

