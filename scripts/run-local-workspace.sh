#!/usr/bin/env bash
# 本地运行 Harvey Web 版，指定工作区目录
# 用法: ./scripts/run-local-workspace.sh
# 或: HARVEY_WORKSPACE_PATH=/path/to/workspace ./scripts/run-local-workspace.sh

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

# 默认工作区目录（纳芯微 NS800RT7P65 SDK）
export HARVEY_WORKSPACE_PATH="${HARVEY_WORKSPACE_PATH:-/Users/neal/Downloads/纳芯微MCU处理/NS800RT7P65_Development_Kit_20250821/NS800RT7P65}"

# API 配置
export ANTHROPIC_AUTH_TOKEN="${ANTHROPIC_AUTH_TOKEN:-sk-sp-1b5648ab851c4bcfbfb2cc56b813a9f6}"
export ANTHROPIC_BASE_URL="${ANTHROPIC_BASE_URL:-https://coding.dashscope.aliyuncs.com/apps/anthropic}"
export HARVEY_DEFAULT_MODEL="${HARVEY_DEFAULT_MODEL:-glm-4.7}"

# Core service 模式
export USE_CORE_SERVICE=true
export HARVEY_API_PORT="${HARVEY_API_PORT:-8787}"
export HARVEY_API_ONLY=1
export API_TIMEOUT_MS="${API_TIMEOUT_MS:-300000}"
export CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC="${CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC:-1}"

# DevKit 可选（本地无 DevKit 时不影响 API 功能）
export HARVEY_DEVKIT_BASE_URL="${HARVEY_DEVKIT_BASE_URL:-}"
export HARVEY_CREDIT_CHECK="${HARVEY_CREDIT_CHECK:-false}"

echo "[run-local-workspace] Workspace: $HARVEY_WORKSPACE_PATH"
echo "[run-local-workspace] Model: $HARVEY_DEFAULT_MODEL"
echo "[run-local-workspace] API: $ANTHROPIC_BASE_URL"
echo "[run-local-workspace] Starting Harvey API on port $HARVEY_API_PORT..."
echo ""
echo "  Web 调试页: http://localhost:$HARVEY_API_PORT/web"
echo "  Health:     http://localhost:$HARVEY_API_PORT/health"
echo ""

exec bun run harvey:api:core:dev
