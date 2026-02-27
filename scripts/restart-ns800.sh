#!/usr/bin/env bash
# 重启 Harvey NS800 服务（修复卡顿问题后的快速重启）
set -euo pipefail

echo "🔄 正在重启 Harvey NS800 服务..."

# 1. 停止所有相关进程
echo "1️⃣  停止旧进程..."
pkill -f "HARVEY_API_PORT=8787" 2>/dev/null || true
pkill -f "vite.*renderer" 2>/dev/null || true
sleep 2

# 2. 清理状态
echo "2️⃣  清理临时状态..."
rm -rf /tmp/harvey-ns800/*.log 2>/dev/null || true

# 3. 重新启动
echo "3️⃣  启动服务..."
cd "$(dirname "${BASH_SOURCE[0]}")/.."
exec ./scripts/run-local-ns800.sh
