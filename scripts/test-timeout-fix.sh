#!/usr/bin/env bash
# 测试 Harvey "Generating" 卡顿修复
set -euo pipefail

echo "🧪 测试 Harvey 超时修复"
echo ""

# 颜色定义
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
NC='\033[0m' # No Color

# 测试 1: 检查修改是否应用
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "测试 1: 检查代码修改"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

if grep -q "IDLE_TIMEOUT_MS.*120_000" src/main/lib/trpc/routers/claude.ts; then
    echo -e "${GREEN}✓${NC} 后端空闲超时已添加 (2 分钟)"
else
    echo -e "${RED}✗${NC} 后端超时未找到"
    exit 1
fi

if grep -q "resetIdleTimeout" src/main/lib/trpc/routers/claude.ts; then
    echo -e "${GREEN}✓${NC} 后端重置逻辑已添加"
else
    echo -e "${RED}✗${NC} 后端重置逻辑未找到"
    exit 1
fi

if grep -q "IDLE_TIMEOUT_MS.*120_000" src/renderer/features/agents/lib/ipc-chat-transport.ts; then
    echo -e "${GREEN}✓${NC} 前端空闲超时已添加 (2 分钟)"
else
    echo -e "${RED}✗${NC} 前端超时未找到"
    exit 1
fi

if grep -q "resetIdleTimer" src/renderer/features/agents/lib/ipc-chat-transport.ts; then
    echo -e "${GREEN}✓${NC} 前端重置逻辑已添加"
else
    echo -e "${RED}✗${NC} 前端重置逻辑未找到"
    exit 1
fi

echo ""

# 测试 2: 检查脚本
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "测试 2: 检查重启脚本"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

if [ -x scripts/restart-ns800.sh ]; then
    echo -e "${GREEN}✓${NC} 重启脚本存在且可执行"
else
    echo -e "${RED}✗${NC} 重启脚本不可执行"
    exit 1
fi

if [ -f docs/FIX_GENERATING_HANG.md ]; then
    echo -e "${GREEN}✓${NC} 修复文档已创建"
else
    echo -e "${RED}✗${NC} 修复文档未找到"
    exit 1
fi

echo ""

# 测试 3: 检查服务状态
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo "测试 3: 检查服务状态"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"

if pgrep -f "HARVEY_API_PORT=8787" > /dev/null; then
    echo -e "${YELLOW}⚠${NC}  后端 API 正在运行 (PID: $(pgrep -f 'HARVEY_API_PORT=8787'))"
    echo "   需要重启以应用修复"
else
    echo -e "${YELLOW}ℹ${NC}  后端 API 未运行"
fi

if pgrep -f "vite.*renderer" > /dev/null; then
    echo -e "${YELLOW}⚠${NC}  前端开发服务器正在运行"
    echo "   需要重启以应用修复"
else
    echo -e "${YELLOW}ℹ${NC}  前端开发服务器未运行"
fi

echo ""
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo -e "${GREEN}✅ 所有代码修改已成功应用！${NC}"
echo "━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━"
echo ""
echo "下一步操作:"
echo "  1. 重启服务: ./scripts/restart-ns800.sh"
echo "  2. 访问前端: http://localhost:5173"
echo "  3. 测试问题: 问一个简单的 NS800 问题"
echo "  4. 查看日志: tail -f /tmp/harvey-ns800/api.log"
echo ""
