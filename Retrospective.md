# Harvey Web 端打通技术复盘

**复盘时间**: 2026-02-13  
**任务目标**: 实现 Web 端 (`/web/full`) 与桌面端功能对等，完整支持聊天对话功能

---

## 优先级分级说明

- **P0 (Critical)**: 阻塞核心功能，必须立即解决
- **P1 (High)**: 影响用户体验，需要优先处理
- **P2 (Medium)**: 技术债务，可延后但需规划
- **P3 (Low)**: 优化项，按需处理

---

## P0: 核心功能阻塞问题

### 1. tRPC HTTP/SSE 序列化不一致导致流式传输失败

**问题现象**:
```bash
tRPC claude.chat error: [{"code":"invalid_type","expected":"object","received":"undefined","path":[],"message":"Required"}]
```

**根本原因**:
- Web 端使用 HTTP transport 调用 tRPC 时，未使用与后端一致的序列化器
- 后端 `createHTTPHandler` 配置了 `transformer: superjson`，但前端发送请求时未使用 superjson 序列化
- 导致后端接收到的 input 为 `undefined`

**解决方案**:
```typescript
// scripts/web-chat-smoke.mjs (测试脚本示例)
import superjson from "superjson"

// 发送请求时序列化
const serialized = superjson.serialize(input)
const inputParam = encodeURIComponent(JSON.stringify(serialized))

// 接收响应时反序列化
const data = superjson.deserialize(response)
```

**影响范围**:
- 所有 tRPC HTTP 调用（queries、mutations、subscriptions）
- Web 端无法发送消息、创建项目/会话等

**预防措施**:
- [ ] 在 tRPC client 配置中统一使用 `superjson` transformer
- [ ] 添加 E2E 测试验证序列化一致性
- [ ] 文档化前后端序列化配置要求

**学习要点**:
> tRPC 在不同 transport（IPC vs HTTP）下，transformer 必须前后端一致。HTTP 场景下序列化逻辑容易被忽略。

---

### 2. SSE 订阅路径错误导致 404

**问题现象**:
```bash
GET /api/trpc/claude.chat.subscribe?input=...
HTTP 404: No procedure found on path "claude.chat.subscribe"
```

**根本原因**:
- tRPC subscription 在 HTTP/SSE 模式下，路径为 procedure 本身（`claude.chat`），而不是 `.subscribe`
- `.subscribe()` 是客户端方法调用，不是 URL 路径的一部分

**解决方案**:
```javascript
// 错误写法
const url = `${BASE_URL}/api/trpc/claude.chat.subscribe?input=...`

// 正确写法
const url = `${BASE_URL}/api/trpc/claude.chat?input=...`
```

**影响范围**:
- Web 端无法建立 SSE 连接
- 流式消息无法返回

**预防措施**:
- [ ] 在 tRPC 文档中明确 subscription HTTP endpoint 命名规则
- [ ] 添加 integration test 覆盖 SSE subscription

**学习要点**:
> tRPC subscription 的 HTTP endpoint 是 procedure path，`.subscribe()` 仅是客户端 API。

---

### 3. tRPC Query 使用 POST 方法导致 405

**问题现象**:
```bash
POST /api/trpc/projects.list
HTTP 405: METHOD_NOT_SUPPORTED
```

**根本原因**:
- tRPC query procedures 使用 HTTP GET
- tRPC mutation procedures 使用 HTTP POST
- 测试脚本错误地对 query 使用了 POST 请求

**解决方案**:
```javascript
// 拆分 query 和 mutation 的请求方法
async function trpcQuery(path, input) {
  const url = `${BASE_URL}/api/trpc/${path}?input=${encodeURIComponent(JSON.stringify(input))}`
  return fetch(url, { method: "GET" })
}

async function trpcMutation(path, input) {
  return fetch(`${BASE_URL}/api/trpc/${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input)
  })
}
```

**影响范围**:
- 所有 query 操作（list、get 等）失败

**预防措施**:
- [ ] 在 tRPC wrapper 中自动根据 procedure 类型选择 HTTP 方法
- [ ] 添加 ESLint 规则检测 query/mutation 调用方式

**学习要点**:
> tRPC query 和 mutation 的 HTTP 方法约定必须遵守，不能混用。

---

### 4. Electron 模块在 Web/API-only 模式下引用崩溃

**问题现象**:
```bash
ReferenceError: BrowserWindow is not defined
```

**根本原因**:
- `projects.ts` 中直接引用 `BrowserWindow`，但在 API-only 模式（无 Electron runtime）下该模块不存在
- Node.js HTTP server 模式不包含 Electron 依赖

**解决方案**:
```typescript
// src/main/lib/trpc/routers/projects.ts
function getRequestWindow(
  ctx: { getWindow?: () => BrowserWindow | null } | undefined,
): BrowserWindow | null {
  // 运行时检测 Electron 模块是否可用
  if (typeof BrowserWindow === "undefined") return null
  
  try {
    return ctx?.getWindow?.() ?? BrowserWindow.getFocusedWindow() ?? null
  } catch (error) {
    console.warn("[Projects] Failed to resolve window:", error)
    return null
  }
}
```

**影响范围**:
- Web 模式启动即崩溃
- 所有依赖 Electron API 的路由不可用

**预防措施**:
- [ ] 所有 Electron API 调用增加 `typeof` 运行时检测
- [ ] 使用依赖注入模式替代直接引用全局对象
- [ ] 增加 API-only 模式的 CI 测试

**学习要点**:
> 跨平台代码必须做运行时能力检测，不能假设环境一定存在特定全局对象。

---

## P1: 用户体验影响问题

### 5. Web 端 SSE 静默失败无超时提示

**问题现象**:
- 用户发送消息后，UI 一直显示 loading
- 前端未收到任何错误提示
- Network 面板显示 SSE 连接未建立或超时

**根本原因**:
- tRPC subscription 失败时，`onError` 可能不会立即触发
- 网络层超时、服务端未响应等场景下，前端无感知机制

**解决方案**:
```typescript
// src/renderer/features/agents/lib/ipc-chat-transport.ts
let firstChunkReceived = false
const firstChunkTimer = setTimeout(() => {
  if (firstChunkReceived) return
  console.warn(`[SD] R:TIMEOUT sub=${subId}`)
  toast.error("前端未收到流式数据（SSE 可能未建立）。请查看 Network /api/trpc/claude.chat")
}, 15000) // 15 秒超时

const sub = trpcClient.claude.chat.subscribe(input, {
  onData: (chunk) => {
    if (!firstChunkReceived) {
      firstChunkReceived = true
      clearTimeout(firstChunkTimer)
    }
    // ... 处理数据
  },
  onError: (err) => {
    clearTimeout(firstChunkTimer)
    // ... 处理错误
  },
  onComplete: () => {
    clearTimeout(firstChunkTimer)
    // ... 处理完成
  }
})
```

**影响范围**:
- Web 端用户体验差
- 难以定位网络/服务端问题

**预防措施**:
- [ ] 根据网络情况调优超时阈值（当前 15 秒）
- [ ] 增加重试机制
- [ ] 添加服务端健康检查 endpoint

**学习要点**:
> 异步流式传输必须设置首包超时检测，避免用户长时间等待无响应。

---

### 6. 外部 API 模型名称/余额问题

#### 6.1 Zhipu API 余额不足

**问题现象**:
```json
{
  "error": {
    "code": "1305",
    "message": "API Error: 402 Insufficient balance"
  }
}
```

**根本原因**:
- API key 余额不足或达到使用限额

**解决方案**:
- 充值或更换 API key
- 前端增加余额检查提示

#### 6.2 nextopenai 模型名称错误

**问题现象**:
```bash
HTTP 503: model_not_found
Model: claude-sonnet-4-5-20250929-thinking
```

**根本原因**:
- 使用了不存在的模型名称后缀 `-thinking`
- 通过 `curl https://api.nextopenai.com/v1/models` 获取可用模型列表，确认正确名称为 `claude-sonnet-4-5-20250929`

**解决方案**:
```bash
# 获取可用模型
curl -H "Authorization: Bearer sk-xxx" https://api.nextopenai.com/v1/models | jq .

# 使用正确模型名
"modelName": "claude-sonnet-4-5-20250929"
```

**影响范围**:
- Web 端无法发送消息
- 所有 AI 交互失败

**预防措施**:
- [ ] 在设置界面增加模型名称验证
- [ ] 提供常见服务商的模型列表预设
- [ ] 添加 "Test API" 功能验证配置

**学习要点**:
> 集成第三方 API 前，先通过官方文档或 `/models` endpoint 确认可用模型列表。

---

### 7. Web 端未配置自定义模型时可发送消息

**问题现象**:
- Web 端无官方 Anthropic API 支持
- 用户未配置自定义模型时，发送消息后无响应

**根本原因**:
- 前端未阻止无配置情况下的消息发送
- 后端返回错误但前端未友好展示

**解决方案**:
```typescript
// src/renderer/features/agents/main/new-chat-form.tsx
const handleSend = async () => {
  if (isWebMode && !hasCustomClaudeConfig) {
    toast.error("Web 模式需要先配置自定义模型后才能发送消息。")
    setSettingsDialogOpen(true)
    return
  }
  // ... 发送逻辑
}
```

**影响范围**:
- 新用户困惑
- 无效请求增加服务器负载

**预防措施**:
- [ ] 在 Web 端首次访问时引导配置
- [ ] 在 UI 上禁用发送按钮并显示提示
- [ ] 添加配置校验 API

**学习要点**:
> Web 端与桌面端的能力差异需要在 UI 层明确告知用户，避免静默失败。

---

## P2: 技术债务与工程化

### 8. Debug 埋点代码混入生产分支

**问题现象**:
- 多处代码包含临时调试用的 `fetch` 日志调用
- 增加运行时开销，污染日志输出

**遗留位置**:
- `src/renderer/features/agents/lib/ipc-chat-transport.ts`
- `src/renderer/features/agents/main/active-chat.tsx`
- `src/main/lib/harvey/openai-api.ts`
- `src/renderer/lib/trpc-runtime.ts`

**解决方案**:
```typescript
// 方案 1: 使用条件编译
if (process.env.NODE_ENV === "development") {
  fetch("http://localhost:7799/log", { /* ... */ })
}

// 方案 2: 使用 debug 工具库
import debug from "debug"
const log = debug("harvey:chat")
log("message sent", { data })
```

**预防措施**:
- [ ] 建立 debug 分支策略
- [ ] Git pre-commit hook 检测 debug 代码
- [ ] 使用专业日志库替代临时埋点

**学习要点**:
> Debug 埋点应该与功能代码分离，使用环境变量或 feature flag 控制。

---

### 9. Web 端项目选择依赖环境变量

**问题现象**:
- Web 端无法使用原生文件选择对话框
- 通过 `HARVEY_DEFAULT_PROJECT_PATH` 环境变量 fallback
- 缺少文档和用户引导

**解决方案**:
```typescript
// src/main/lib/trpc/routers/projects.ts
const fallbackPath = resolveOpenFolderFallbackPath({
  defaultPath: process.env.HARVEY_DEFAULT_PROJECT_PATH,
  // ... 其他 fallback 策略
})
```

**影响范围**:
- Web 端部署需要额外配置
- 用户体验不如桌面端

**预防措施**:
- [ ] 实现 Web 端项目管理 UI（项目列表、路径输入、最近访问）
- [ ] 文档化环境变量配置
- [ ] 考虑使用 Web File System Access API（浏览器支持有限）

**学习要点**:
> Web 端受浏览器沙箱限制，需要设计不同的文件系统交互模式。

---

### 10. Debug 日志系统不稳定

**问题现象**:
- 多次尝试写入 `.cursor/debug.log` 失败
- `fetch("http://localhost:7799/log")` 无响应
- 需要重启 IDE 才能恢复

**根本原因**:
- Debug logging service (端口 7799) 未启动或崩溃
- 缺少服务健康检查和自动重启机制

**解决方案**:
- 重启 IDE/编辑器重置 debug 环境
- 使用进程管理工具确保服务可用性

**预防措施**:
- [ ] Debug server 增加健康检查 endpoint
- [ ] 客户端增加重连机制
- [ ] 使用更稳定的日志方案（如文件直接写入 + 日志轮转）

**学习要点**:
> 调试工具本身的稳定性非常重要，不应该成为排查问题的阻碍。

---

## P3: 优化与增强

### 11. Web 功能降级 UI 优化

**当前实现**:
- 根据 `canUseDesktopCapability` 条件渲染/隐藏桌面专有功能
- 包括：Terminal、FileSearch、FileViewer、Worktree 等

**可优化方向**:
- [ ] 增加 tooltip 提示"此功能仅桌面端可用"
- [ ] 提供 Web 端替代方案（如只读文件预览、外部终端引导）
- [ ] 统一 capability 检测逻辑，避免重复判断

**学习要点**:
> 功能降级应该对用户透明，提供清晰的能力边界说明。

---

### 12. E2E 测试覆盖

**当前状态**:
- `scripts/web-chat-smoke.mjs` 提供基础冒烟测试
- 覆盖：项目创建 → 会话创建 → 消息发送 → SSE 接收 → 数据持久化

**可扩展方向**:
- [ ] 增加多轮对话测试
- [ ] 测试错误恢复场景（网络中断、超时等）
- [ ] 集成到 CI/CD pipeline
- [ ] 使用 Playwright 进行真实浏览器测试

**学习要点**:
> E2E 测试应该覆盖完整用户路径，包括正常流程和异常场景。

---

## 时间轴总结

| 时间点 | 事件 | 优先级 |
|--------|------|--------|
| T0 | 启动 Web 端，发现 Electron 模块引用崩溃 | P0 |
| T1 | 修复 BrowserWindow 运行时检测 | P0 |
| T2 | 配置 Zhipu API，遇到余额不足 | P1 |
| T3 | 切换到 nextopenai，遇到模型名称错误 | P1 |
| T4 | 纠正模型名称，发现 tRPC query 方法错误 | P0 |
| T5 | 修复 GET/POST 方法使用 | P0 |
| T6 | SSE 订阅路径错误 404 | P0 |
| T7 | 修复订阅路径，发现 superjson 序列化问题 | P0 |
| T8 | 统一使用 superjson，SSE 流式传输成功 | P0 |
| T9 | Debug 日志系统故障，重启 IDE 恢复 | P2 |
| T10 | 增加 SSE 首包超时检测 | P1 |
| T11 | 完成 Web 功能降级 UI 适配 | P1 |
| T12 | E2E 测试验证全流程，Web 端打通 ✅ | - |

---

## 关键经验总结

### 1. 跨平台架构设计
- **原则**: 运行时能力检测优于编译时假设
- **实践**: 所有平台特定 API（Electron、浏览器）都需要 fallback

### 2. tRPC HTTP 调用规范
- Query 使用 GET，Mutation 使用 POST
- Subscription 路径是 procedure 本身，不是 `.subscribe`
- 前后端必须使用相同的 transformer（superjson）

### 3. 流式传输可靠性
- 必须设置首包超时检测
- 区分网络层失败、服务端错误、业务逻辑错误
- 提供用户友好的错误提示和重试机制

### 4. 第三方 API 集成
- 先验证 API 可用性（curl 测试）
- 确认模型列表、参数格式、错误码
- 处理余额、限流、服务降级等场景

### 5. Debug 工具建设
- Debug 代码与业务代码分离
- 日志系统本身要稳定可靠
- 提供标准化的问题排查流程

---

## 后续改进建议

### 短期 (1-2 周)
1. [ ] 移除所有临时 debug 埋点，使用专业日志库
2. [ ] 补充 Web 端部署文档（环境变量、启动命令）
3. [ ] 增加自定义模型配置校验和测试功能
4. [ ] 优化 SSE 超时阈值和重试策略

### 中期 (1-2 月)
1. [ ] 实现 Web 端项目管理 UI，减少环境变量依赖
2. [ ] 增加 API-only 模式的 CI 测试覆盖
3. [ ] 建立 Web/Desktop 功能对比矩阵文档
4. [ ] 实现 Web 端 onboarding 流程（可选）

### 长期 (3+ 月)
1. [ ] 探索 Web File System Access API 提升文件操作体验
2. [ ] 实现 Web 端的只读文件预览功能
3. [ ] 建立多租户/多项目管理方案
4. [ ] 性能优化：SSE 连接池、消息批处理

---

**文档维护者**: Claude (Agent)  
**最后更新**: 2026-02-13  
**相关文档**: `process.md`, `CLAUDE.md`
