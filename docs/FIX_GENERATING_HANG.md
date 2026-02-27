# 修复 "Generating" 卡住问题

## 问题描述

当使用 Harvey NS800 模式时，如果 AI 响应过程中：
- 模型长时间思考（>2 分钟无输出）
- MCP 工具调用超时或卡住
- 上游 API（GLM-4.7）暂停或网络抖动

界面会一直显示 "Generating..." 转圈，无法自动恢复。

## 解决方案

### 1. 新增两层超时机制

#### **首次响应超时**（20 秒）
- 如果发送请求后 20 秒内没有收到**任何**响应
- 自动终止并提示错误
- 适用场景：后端未启动、网络完全断开

#### **空闲超时**（2 分钟）
- 如果已经开始响应，但后续 **2 分钟**内没有新数据
- 自动终止并提示用户
- 适用场景：
  - MCP 工具调用卡住（查 SDK 文档、执行命令等）
  - 模型长时间思考复杂问题
  - 上游 API 暂停或限流

### 2. 修改的文件

**后端** (`src/main/lib/trpc/routers/claude.ts`):
- 行 ~1860: 添加 `idleTimeout` 和 `resetIdleTimeout()` 逻辑
- 行 ~1921: 每收到消息时重置空闲超时
- 行 ~2328, ~2492: 清理空闲超时定时器

**前端** (`src/renderer/features/agents/lib/ipc-chat-transport.ts`):
- 行 ~220: 添加前端空闲超时检测
- 行 ~274: 每收到 chunk 重置空闲超时
- 行 ~506, ~525, ~542: 清理定时器

### 3. 用户体验改进

- **首次超时提示**:  
  `流式数据超时：20 秒内未收到首个响应...`

- **空闲超时提示**:  
  `流式数据空闲超时：2 分钟内无新响应。可能卡在工具调用或模型长时间思考。`

- **后端日志**: 记录超时类型 (`FIRST_CHUNK_TIMEOUT` / `IDLE_TIMEOUT`)

## 使用方法

### 快速重启（应用修复）

```bash
# 方式 1: 使用重启脚本（推荐）
cd /Users/neal/Downloads/AI-agent-project/Harvey
./scripts/restart-ns800.sh

# 方式 2: 手动重启
pkill -f "HARVEY_API_PORT=8787"
pkill -f "vite.*renderer"
./scripts/run-local-ns800.sh
```

### 调整超时时间

如果 2 分钟太短（例如处理超大文件或复杂问题），可以修改：

**后端** (`src/main/lib/trpc/routers/claude.ts` 行 ~1862):
```typescript
const IDLE_TIMEOUT_MS = 180_000 // 改为 3 分钟
```

**前端** (`src/renderer/features/agents/lib/ipc-chat-transport.ts` 行 ~233):
```typescript
const IDLE_TIMEOUT_MS = 180_000 // 改为 3 分钟
```

## 验证修复

### 正常场景
1. 启动 Harvey NS800
2. 问简单问题：`NS800 的 GPIO 配置在哪个文件？`
3. 应该正常响应，无超时

### 超时场景（模拟）
1. **首次超时**: 停止后端 API，发送消息 → 20 秒后提示超时
2. **空闲超时**: 问一个需要大量 MCP 调用的复杂问题 → 若卡住 2 分钟，自动超时

### 查看日志
```bash
# 后端日志
tail -f /tmp/harvey-ns800/api.log

# 查找超时相关日志
grep -i "timeout\|idle" /tmp/harvey-ns800/api.log
```

## 常见问题

### Q: 为什么选择 2 分钟？
A: 
- GLM-4.7 在复杂问题时需要 30-60 秒思考是正常的
- MCP 工具调用（如 grep 大代码库）可能需要 30-90 秒
- 2 分钟是容错和用户体验的平衡点
- 真正卡死的情况通常会立即显现，不需要等太久

### Q: 会不会误杀正常的长响应？
A: 
- 只要**有新数据流**，就会持续重置超时
- 只有**完全无输出** 2 分钟才会超时
- 长回答（如生成大段代码）会持续有 chunk 流出，不会被杀

### Q: 超时后数据会丢失吗？
A: 
- 已经接收的数据会保留在界面
- 只是终止后续等待
- 可以重新发送问题或简化问题

## 性能影响

- **内存**: 每个流增加 1 个定时器（~几十字节）
- **CPU**: 定时器触发时才执行检查（空闲时无开销）
- **网络**: 无影响

## 回滚方法

如果修复导致问题，可以回滚：

```bash
cd /Users/neal/Downloads/AI-agent-project/Harvey
git diff src/main/lib/trpc/routers/claude.ts
git diff src/renderer/features/agents/lib/ipc-chat-transport.ts

# 回滚
git checkout src/main/lib/trpc/routers/claude.ts
git checkout src/renderer/features/agents/lib/ipc-chat-transport.ts
```

## 版本信息

- **修复日期**: 2026-02-27
- **适用版本**: Harvey v0.x (NS800 本地部署)
- **依赖**: 无新增依赖

## 相关文件

- 后端超时: `src/main/lib/trpc/routers/claude.ts`
- 前端超时: `src/renderer/features/agents/lib/ipc-chat-transport.ts`
- 启动脚本: `scripts/run-local-ns800.sh`
- 重启脚本: `scripts/restart-ns800.sh`
