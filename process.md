# Harvey 项目过程记录（process）

更新时间：2026-02-13  
仓库路径：`/Users/neal/Downloads/AI-agent-project/Harvey`

## 1. 项目背景与目标要求

### 1.1 项目背景

- 项目是基于 Electron 的 AI 编码助手（1Code/Harvey 方向）。
- 当前同时存在桌面端（Electron）与 Web 访问路径（如 `/web/full`）。
- 已接入自定义模型方案（包含 Zhipu `glm-4.7` 使用场景）。

### 1.2 你的核心要求（已明确）

- Web 和桌面端要 **完全隔离**（不能再互相依赖 runtime/preload 能力）。
- Web 端不要 onboarding 初始流程，**直接进入聊天界面**。
- 需要把问题定位流程工程化：增加测试、增加日志、能复现与验证，不再靠纯手工反复点 UI。
- 最终目标是把 Web 跑通并稳定（至少包含：选项目、建 chat、发消息、收流式结果）。

## 2. 你之前遇到的问题与处理结果

### 2.1 `Select folder` 点击后卡住 / 无反应

现象：
- 在 `/web/full` 页面点击 `Select folder` 后按钮一直 loading，界面不前进。

原因定位：
- API-only / Web 场景下拿不到可用 `BrowserWindow`，原逻辑在无窗口路径下会提前返回或进入不可用分支，前端表现为“卡住”。

处理：
- 在 `projects.openFolder` 中做了无窗口 fallback 策略，避免无窗口时直接阻塞流程。  
- 前端补充 `openFolder` 返回 `null` 的提示（toast），避免静默失败。

当前状态：
- 已有修复提交（见第 4 节）；但你仍反馈个别场景卡住，说明还存在链路上的二次问题（例如调用返回未消费、状态未重置、路由未切换）。

### 2.2 `Could not find electronTRPC global`

现象：
- Web 访问时报错：找不到 `electronTRPC` 全局对象。

原因定位：
- Web 端误走了 Electron preload 依赖路径。

处理方向：
- 正在将 Web 路径与 Electron 路径彻底拆分，减少/移除 Web 对 preload 注入能力的依赖。

### 2.3 `No procedure found on path "chats.create"`

现象：
- 点击创建/发送相关操作时报 TRPC 路由不存在。

原因定位：
- 前后端调用路径或运行入口不一致（Web 调用的 endpoint/router 与实际运行服务注册不一致）。

处理：
- 结合服务启动日志和路由调用日志检查 `chats.create` 链路；
- 在你提供日志中已看到 `chats.create` 被调用并成功创建记录，说明该问题不是持续性必现，而是环境/入口切换时发生。

### 2.4 输入 query 后一直 loading

现象：
- 输入发送后 UI 长时间无响应，聊天流不结束。

处理：
- 增加运行时日志模块，记录聊天流生命周期（start/timeout/error/end/cleanup）；
- 在聊天流增加首包 watchdog，首包超时可落日志并结束异常流；
- 新增相关测试，覆盖关键状态路径。

当前状态：
- 诊断能力已补，但还需要继续用日志对齐一次完整链路（前端请求 -> 后端收包 -> 模型首包 -> 前端消费首包）。

### 2.5 页面不可滚动

现象：
- Web 页面内容溢出但无法滚动。

处理：
- 已做样式层修复（滚动容器/overflow 方向调整）。

当前状态：
- 你反馈“可以了”，该问题已阶段性关闭。

## 3. 已完成的主要改动

### 3.1 已提交改动

- `src/main/lib/trpc/routers/projects.ts`
  - 无窗口场景下 openFolder/fallback 处理。
- `src/renderer/features/onboarding/select-repo-page.tsx`
- `src/renderer/features/agents/components/project-selector.tsx`
- `src/renderer/features/agents/main/new-chat-form.tsx`
- `src/renderer/components/dialogs/settings-tabs/agents-project-worktree-tab.tsx`
  - 上述前端文件统一补充 `openFolder` 空结果提示。

### 3.2 未提交但已在工作区的关键改动

- Web 直进聊天与 app 视图路径相关：
  - `src/renderer/App.tsx`
  - `src/renderer/features/layout/agents-layout.tsx`
  - `src/renderer/lib/app-view.ts`
  - `src/renderer/lib/app-view.test.ts`
- Web/Electron 运行能力隔离相关：
  - `src/renderer/lib/host-capabilities.ts`
  - `src/renderer/lib/trpc-runtime.ts`
  - `src/renderer/lib/trpc.ts`
- 聊天流调试与日志：
  - `src/main/lib/debug/runtime-log.ts`
  - `src/main/lib/debug/runtime-log.test.ts`
  - `src/main/lib/trpc/routers/claude.ts`
- openFolder 与路由测试：
  - `src/main/lib/trpc/routers/open-folder-fallback.ts`
  - `src/main/lib/trpc/routers/open-folder-fallback.test.ts`
  - `src/main/lib/trpc/routers/projects.open-folder.integration.test.ts`

## 4. Git 提交记录（当前可见）

最新提交：

- `410711c` `fix(web): prevent select-folder hang in api-only mode`
  - 包含：`projects.openFolder` 无窗口场景修复 + 多处前端 null 提示处理。

近期历史（节选）：

- `8c86d39` `Release v0.0.60-beta.2`
- `a2b0184` `Release v0.0.60-beta.1`
- `0d773a1` `Release v0.0.59`

## 5. 当前状态结论

- 已解决：
  - 页面不可滚动（阶段性）
  - openFolder 的一类无窗口卡死问题（已有提交）
- 仍需收敛：
  - Web 端“点击后持续 loading”在部分链路仍存在
  - Web/Electron 完全隔离尚未最终收口
  - “直接进聊天”逻辑虽已改动，但需要与现有路由/状态机做最终一致性验证

## 6. 下一步执行建议（按优先级）

1. 先完成“Web 与 Electron 完全隔离”的最小闭环提交（仅保留必要改动，避免混入无关文件）。
2. 对“发送消息一直 loading”做一次标准化链路排查（前端 Network + 后端 runtime-log + TRPC 响应状态）。
3. 增加一个 e2e 冒烟测试（至少覆盖：进入 `/web/full` -> 新建会话 -> 发送消息 -> 收到首条响应）。
4. 最后再做提交整理（功能提交、测试提交、日志能力提交分开）。


## 6.1 Web 端全流程打通（2026-02-13）

**开发阶段：Phase 1-4 完整实施**

### Phase 1: Electron 模块安全性修复
- `projects.ts` 中 `getRequestWindow` 增加 `typeof BrowserWindow === "undefined"` 检查
- `openFolder` mutation 传递 `HARVEY_DEFAULT_PROJECT_PATH` 环境变量到 fallback 路径解析
- 修复 API-only 模式下 Electron 模块引用导致的崩溃

### Phase 2: Web 项目初始化与 Worktree 跳过
- `new-chat-form.tsx` 中 Web 模式强制 `useWorktree=false`
- `App.tsx` 增加 `openFolderAttempted` 状态防止 openFolder 返回 null 时的无限循环
- Web 模式下未配置自定义模型时阻止发送消息，引导用户配置

### Phase 3: tRPC HTTP/SSE 流式传输修复
- `openai-api.ts` 中配置 `createHTTPHandler` 使用 `superjson` transformer
- 移除对 `/api/trpc` 路径的条件阻断，确保 tRPC 始终可用
- 修复 `startHarveyApiServer` 返回动态分配端口
- `ipc-chat-transport.ts` 增加 15 秒首包超时检测，提示用户 SSE 未建立

### Phase 4: Web 功能降级与 E2E 测试
- `active-chat.tsx` 中根据 `canUseDesktopCapability` 条件渲染 Terminal、FileSearch、FileViewer 等桌面专有功能
- 新增 `scripts/web-chat-smoke.mjs` E2E 测试脚本：
  - 使用 `superjson` 进行 tRPC 序列化/反序列化
  - 拆分 `trpcQuery` (GET) 和 `trpcMutation` (POST)
  - 正确订阅 `claude.chat` SSE endpoint
  - 验证消息持久化到数据库

### 6.2 关键成功点

1. **Zhipu API 集成成功**：从余额不足错误恢复，切换 API key 后正常工作
2. **nextopenai 模型名称纠正**：从 `claude-sonnet-4-5-20250929-thinking` 修正为 `claude-sonnet-4-5-20250929`
3. **tRPC 序列化问题解决**：全面使用 `superjson` 实现前后端数据类型一致性
4. **SSE 流式传输调通**：正确配置 tRPC subscription 路径和参数编码
5. **Debug 日志系统建立**：通过运行时埋点成功定位前后端交互问题
6. **Web 端完整流程验证**：项目选择 → 创建会话 → 发送消息 → 接收流式响应全链路打通

### 6.3 遗留技术债务

- Debug 埋点代码仍在主分支（fetch logs in `ipc-chat-transport.ts`, `active-chat.tsx`, `openai-api.ts`, `trpc-runtime.ts`）
- Web 端项目选择 fallback 逻辑依赖环境变量 `HARVEY_DEFAULT_PROJECT_PATH`，需要文档化
- SSE 首包超时阈值（15 秒）需要根据实际网络情况调优

