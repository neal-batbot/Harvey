#!/usr/bin/env bash
# 本地运行 Harvey Web 版（前端 5173 + 后端 8787）
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
STATE_DIR="${HARVEY_STATE_DIR:-/tmp/harvey-ns800}"
WORKSPACE_PATH="${HARVEY_WORKSPACE_PATH:-/Users/neal/Downloads/纳芯微MCU处理/NS800RT7P65_Development_Kit_20250821/NS800RT7P65}"

mkdir -p "$STATE_DIR"

echo "[run-local-ns800] workspace: $WORKSPACE_PATH"
echo "[run-local-ns800] model: glm-4.7"
echo ""

# 1. 启动后端 API（后台）
echo "=== 启动后端 API (8787) ==="
export USE_CORE_SERVICE=true
export HARVEY_API_PORT=8787
export HARVEY_API_ONLY=1
export HARVEY_WORKSPACE_PATH="$WORKSPACE_PATH"
export HARVEY_WEB_WORKSPACE_PATH="$WORKSPACE_PATH"
export ANTHROPIC_AUTH_TOKEN="${ANTHROPIC_AUTH_TOKEN:-sk-sp-1b5648ab851c4bcfbfb2cc56b813a9f6}"
export ANTHROPIC_BASE_URL="${ANTHROPIC_BASE_URL:-https://coding.dashscope.aliyuncs.com/apps/anthropic}"
export HARVEY_DEFAULT_MODEL="${HARVEY_DEFAULT_MODEL:-glm-4.7}"
export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC="${CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:-1}"
export API_TIMEOUT_MS="${API_TIMEOUT_MS:-300000}"

# 停止旧进程
pkill -f "HARVEY_API_PORT=8787" 2>/dev/null || true
sleep 2

cd "$ROOT_DIR"
nohup bun run harvey:api:core:dev > "$STATE_DIR/api.log" 2>&1 &
API_PID=$!
echo "[run-local-ns800] API PID: $API_PID, 日志: $STATE_DIR/api.log"

# 等待 API 就绪
for i in $(seq 1 30); do
  if curl --noproxy '*' -sS --max-time 2 http://localhost:8787/health >/dev/null 2>&1; then
    echo "[run-local-ns800] ✓ API 就绪"
    break
  fi
  [[ $i -eq 30 ]] && echo "[run-local-ns800] ✗ API 启动超时" && exit 1
  sleep 1
done

# 2. 启动前端（前台，Ctrl+C 可停止）
echo ""
echo "=== 启动前端开发服务器 (5173) ==="
export VITE_USE_CORE_SERVICE=true
export VITE_TRPC_URL=/api/trpc
export VITE_HARVEY_BACKEND_URL=""
export VITE_HARVEY_WEB_LOGIN_GATE=false
export VITE_HARVEY_DEFAULT_MODEL=glm-4.7

echo "[run-local-ns800]"
echo "[run-local-ns800] ✓ 前端地址: http://localhost:5173"
echo "[run-local-ns800] ✓ 后端 API: http://localhost:8787"
echo "[run-local-ns800]"
echo "[run-local-ns800] 按 Ctrl+C 停止服务"
echo ""

# 使用纯 Web 模式的 Vite（不启动 Electron 窗口）
exec bun vite --config vite.renderer.config.ts
