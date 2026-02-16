# Harvey

[Harvey](https://harvey.dev)

By Harvey Team

> **Platforms:** macOS, Linux, and Windows. Windows support improved thanks to community contributions from [@jesus-mgtc](https://github.com/jesus-mgtc) and [@evgyur](https://github.com/evgyur).

## Features

### Run Claude agents the right way

Run agents locally, in worktrees, in background — without touching main branch.

- **Git Worktree Isolation** - Each chat session runs in its own isolated worktree
- **Background Execution** - Run agents in background while you continue working
- **Local-first** - All code stays on your machine, no cloud sync required
- **Branch Safety** - Never accidentally commit to main branch

---

### UI that finally respects your code

Cursor-like UI for Claude Code with diff previews, built-in git client, and the ability to see changes before they land.

- **Diff Previews** - See exactly what changes Claude is making in real-time
- **Built-in Git Client** - Stage, commit, and manage branches without leaving the app
- **Change Tracking** - Visual diffs and PR management
- **Real-time Tool Execution** - See bash commands, file edits, and web searches as they happen

---

### Plan mode that actually helps you think

Claude asks clarifying questions, builds structured plans, and shows clean markdown preview — all before execution.

- **Clarifying Questions** - Claude asks what it needs to know before starting
- **Structured Plans** - See step-by-step breakdown of what will happen
- **Clean Markdown Preview** - Review plans in readable format
- **Review Before Execution** - Approve or modify the plan before Claude acts

---

### More Features

- **Plan & Agent Modes** - Read-only analysis or full code execution permissions
- **Project Management** - Link local folders with automatic Git remote detection
- **Integrated Terminal** - Full terminal access within the app

## Installation

### Option 1: Build from source (free)

```bash
# Prerequisites: Bun, Python, Xcode Command Line Tools (macOS)
bun install
bun run claude:download  # Download Claude binary (required!)
bun run build
bun run package:mac  # or package:win, package:linux
```

> **Important:** The `claude:download` step downloads the Claude CLI binary which is required for the agent chat to work. If you skip this step, the app will build but agent functionality won't work.

### Option 2: Subscribe to Harvey (recommended)

Get pre-built releases + background agents support by subscribing at [harvey.dev](https://harvey.dev).

Your subscription helps us maintain and improve Harvey.

## Development

```bash
bun install
bun run claude:download  # First time only
bun run dev
bun run ts:check         # Core strict gate (auth/index/windows/harvey/core-trpc)
```

### Harvey + Harvey-DevKit 正式联调启动

前提：`Harvey-DevKit` 已在 `http://localhost:3000` 启动并完成 `saas:migrate:v1`、`saas:seed:v1`。

1. 启动 Harvey API（8787）：

```bash
ANTHROPIC_AUTH_TOKEN=<your_provider_api_key> \
ANTHROPIC_BASE_URL=https://open.bigmodel.cn/api/anthropic \
API_TIMEOUT_MS=3000000 \
CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC=1 \
HARVEY_CREDIT_CHECK=true \
HARVEY_WORKSPACE_QUOTA_ENFORCED=true \
HARVEY_DEVKIT_BASE_URL=http://localhost:3000 \
HARVEY_INTERNAL_API_KEY=dev-internal-key \
bun run harvey:api:core:dev
```

生产模式（不依赖 dev server）：

```bash
HARVEY_API_PORT=8787 \
HARVEY_DEVKIT_BASE_URL=http://localhost:3000 \
HARVEY_INTERNAL_API_KEY=dev-internal-key \
HARVEY_CREDIT_CHECK=true \
HARVEY_WORKSPACE_QUOTA_ENFORCED=true \
node scripts/validate-gateway-env.mjs && bun run harvey:api:prod
```

2. 健康检查：

```bash
curl --noproxy '*' http://localhost:8787/health
curl --noproxy '*' http://localhost:3000/api/health
```

3. OpenAI 兼容接口联调：

```bash
curl --noproxy '*' http://localhost:8787/v1/chat/completions \
  -H 'content-type: application/json' \
  -H 'x-api-key: dev-internal-key' \
  -H 'x-user-id: dev-user-001' \
  -H 'x-organization-id: dev-org-001' \
  -d '{"model":"glm-4.5","stream":false,"messages":[{"role":"user","content":"reply exactly: OK"}],"metadata":{"chat_id":"demo-chat","sub_chat_id":"demo-sub","mode":"agent"}}'
```

4. 查看积分是否扣减（在 DevKit）：

```bash
curl --noproxy '*' -X POST http://localhost:3000/api/user/get-user-credits \
  -H 'x-harvey-internal-key: dev-internal-key' \
  -H 'x-harvey-user-id: dev-user-001' \
  -H 'x-organization-id: dev-org-001'
```

注意：

- 本地联调请使用 `--noproxy '*'`，避免系统代理导致 `localhost` 返回 `502`。
- 租户字段推荐 `x-organization-id`；`x-tenant-id` 仅兼容保留。
- 工作区配额默认开启硬拦截；可用 `HARVEY_WORKSPACE_QUOTA_ENFORCED=false` 临时关闭。

### UI 入口（开发联调）

- 正式 Web 入口（登录/会话）：`http://localhost:3000`（Harvey-DevKit）
- 正式 Desktop 入口：`bun run dev`（Electron）
- Harvey Web：`http://localhost:5173`（端口被占用时以终端输出为准，如 5174）
- API 调试页（仅联调，不是正式产品 Web 页面）：`http://localhost:8787/web/full/`
- Renderer 调试入口（同 Harvey Web）：`http://localhost:5173`

关键开关：

- `VITE_HARVEY_WEB_LOGIN_GATE=true`：5173 强制登录引导（默认开启，登录后回到 5173）
- `MAIN_VITE_HARVEY_DESKTOP_AUTH_V2=true`：Desktop OAuth V2 主链路（默认开启）

### 5173 快速排障（不通 / 黑屏 / `ReferenceError`）

1. 启动顺序（建议）：

```bash
./scripts/start-devkit.sh
./scripts/start-harvey-client.sh
```

2. 端口健康检查：

```bash
curl --noproxy '*' http://localhost:3000/api/health
curl --noproxy '*' -I http://localhost:5173
```

3. 观察 Web 登录链路日志（含 `WebAuth` 高亮）：

```bash
bun run logs:web:follow
```

4. 运行 5173 烟测（会抓浏览器运行时错误）：

```bash
bun run test:web-login-smoke
```

5. 代理场景建议：

- 若本机开启全局代理，请在本地联调命令前加 `NO_PROXY='*'`，避免 `localhost` 被代理导致误报。

### 推荐启动脚本（避免端口混淆）

在 `Harvey` 根目录执行：

```bash
./scripts/start-devkit.sh         # 启动 Harvey-DevKit (3000)
./scripts/start-harvey-web.sh     # 启动 Harvey API + web 可视页 (8787)
./scripts/start-harvey-client.sh  # 启动 Electron 客户端 (5173 + 主进程)
./scripts/stop-all.sh             # 停止上述开发进程
```

生产部署样板：
- `deploy/systemd/harvey-gateway.service.example`
- `deploy/pm2/ecosystem.gateway.config.cjs`

Desktop 灰度发布通道：
- `bun run release:beta`（上传到 `R2_PREFIX=beta`）
- `bun run release:latest`（上传到 `R2_PREFIX=latest`）

调试文档：

- `docs/runbook/dev-startup.md`
- `docs/runbook/auth-debug.md`
- `docs/runbook/credits-debug.md`

### SaaS Smoke (Milestone 0/1)

Run the SaaS baseline + tenant-isolation smoke checks:

```bash
bun run saas:smoke:m0m1
```

Optional mutation checks (consume credits):

```bash
SAAS_RUN_MUTATION=true bun run saas:smoke:m0m1
```

Setup details and acceptance checklist:

- `docs/SAAS_TESTING.md`
- `docs/ACCEPTANCE.md`

## Feedback & Community

Join our [Discord](https://discord.gg/8ektTZGnj4) for support and discussions.

## License

Apache License 2.0 - see [LICENSE](LICENSE) for details.
This project includes third-party open source software; see `THIRD_PARTY_NOTICES.md` where applicable.

# Harveycode
