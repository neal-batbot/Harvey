#!/usr/bin/env bash
set -euo pipefail

STATE_DIR="${HARVEY_STATE_DIR:-/tmp/harvey-mvp}"
CLIENT_LOG="$STATE_DIR/harvey-client.log"
RUNTIME_LOG="${HARVEY_RUNTIME_LOG:-$HOME/Library/Application Support/Agents Dev/logs/harvey-runtime.log}"
KEYWORDS='WebAuth|ReferenceError|Unhandled|desktop_auth_|quota|credits'
SINCE_LINES=200
FOLLOW=true

usage() {
  cat <<USAGE
Usage: $(basename "$0") [--since <lines>] [--follow|--no-follow]
  --since <lines>   Show last N lines first (default: 200)
  --follow          Keep following logs (default)
  --no-follow       Print snapshot only
USAGE
}

while [[ $# -gt 0 ]]; do
  case "$1" in
    --since)
      SINCE_LINES="${2:-}"
      shift 2
      ;;
    --follow)
      FOLLOW=true
      shift
      ;;
    --no-follow)
      FOLLOW=false
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "Unknown arg: $1" >&2
      usage
      exit 1
      ;;
  esac
done

if ! [[ "$SINCE_LINES" =~ ^[0-9]+$ ]]; then
  echo "--since must be a positive integer (lines). got: $SINCE_LINES" >&2
  exit 1
fi

FILES=()
for f in "$CLIENT_LOG" "$RUNTIME_LOG"; do
  if [[ -f "$f" ]]; then
    FILES+=("$f")
  else
    echo "[watch-web-dev-logs] skip missing: $f"
  fi
done

if [[ ${#FILES[@]} -eq 0 ]]; then
  echo "[watch-web-dev-logs] no log files found"
  exit 1
fi

echo "[watch-web-dev-logs] files:"
for f in "${FILES[@]}"; do
  echo "  - $f"
done

echo "[watch-web-dev-logs] keywords: $KEYWORDS"

highlight_stream() {
  awk -v kw="$KEYWORDS" '
    {
      line=$0
      gsub(kw, "\\033[1;31m&\\033[0m", line)
      print line
      fflush()
    }
  '
}

if [[ "$FOLLOW" == "true" ]]; then
  tail -n "$SINCE_LINES" -F "${FILES[@]}" | highlight_stream
else
  tail -n "$SINCE_LINES" "${FILES[@]}" | highlight_stream
fi
