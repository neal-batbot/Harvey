---
name: Harvey 企业定制版规划
overview: 将 Harvey（1Code fork）改造为面向企业的 SaaS 定制版，复用 IC-AI 项目的认证/支付/积分系统作为后台，替换原 21st.dev 依赖，新增多租户、企业技能包、API 计量等能力。
todos:
  - id: deploy-icai
    content: "Phase 0: 部署 IC-AI 后台服务（PostgreSQL + Next.js + Stripe webhook）"
    status: in_progress
  - id: desktop-oauth
    content: "Phase 1.2: IC-AI 新增桌面端 OAuth 端点，Harvey 替换 auth-manager 指向 IC-AI"
    status: pending
  - id: replace-21st
    content: "Phase 2.1: Harvey 全面替换 21st.dev 依赖（config/auth/remote-api/CSP）"
    status: pending
  - id: multi-tenant
    content: "Phase 1.1: IC-AI 新增 organization 表和租户隔离中间件"
    status: pending
  - id: credit-metering
    content: "Phase 1.3 + 4.1: 积分计量对接，Harvey API server 增加计费中间件"
    status: pending
  - id: skill-packs
    content: "Phase 3: 企业技能包系统（数据结构 + 分发机制 + 管理界面）"
    status: pending
  - id: admin-enhance
    content: "Phase 5: 管理后台增强（组织/技能包/用量仪表盘）"
    status: pending
isProject: false
---

# Harvey 企业定制版完整规划

## 一、IC-AI 可复用模块分析

### 可直接复用（改动小）


| IC-AI 模块       | 路径                                            | 复用方式                                             |
| -------------- | --------------------------------------------- | ------------------------------------------------ |
| **支付系统**       | `src/extensions/payment/`                     | 直接复用 Stripe/PayPal 集成，webhook 处理，订单流程            |
| **积分系统**       | `src/shared/models/credit.ts`                 | 直接复用 FIFO 消费、过期管理、积分授予/扣减逻辑                      |
| **RBAC 权限**    | `src/core/rbac/`, schema 中的 role/permission 表 | 直接复用角色、权限、管理面板                                   |
| **API Key 管理** | `src/shared/models/apikey.ts`                 | 直接复用，作为企业客户 API 接入凭证                             |
| **管理后台**       | `src/app/[locale]/(admin)/admin/`             | 复用用户/支付/订阅/积分管理面板                                |
| **数据库 Schema** | `src/config/db/schema.postgres.ts`            | 复用 user/order/subscription/credit/apikey/role 等表 |
| **国际化**        | `src/config/locale/`                          | 复用中英文翻译框架                                        |


### 需要适配改造（改动中）


| IC-AI 模块               | 改造内容                                                      |
| ---------------------- | --------------------------------------------------------- |
| **认证系统** (Better Auth) | 需要：(1) 增加桌面端 OAuth 流程（深链接回调）；(2) 返回与 Harvey 兼容的 token 格式  |
| **积分消费**               | 需要：新增 `transactionScene = "ai_agent"` 场景，按 token 用量/会话数计费 |
| **用户模型**               | 需要：扩展 user 表加入 `organizationId`，实现租户隔离                    |


### 需要新建（IC-AI 没有）


| 功能                    | 说明                                      |
| --------------------- | --------------------------------------- |
| **多租户（Organization）** | IC-AI 是单用户模式，需新增 organization 表和租户隔离中间件 |
| **企业技能包**             | 预配置的 skills/commands 模板，按企业场景分发         |
| **Harvey 桌面端对接层**     | 替换 21st.dev 的 auth/API 调用，指向 IC-AI 后台   |
| **API 用量计量网关**        | 在 Harvey API server 层拦截 AI 调用，扣减积分      |


---

## 二、系统架构设计

```mermaid
graph TB
  subgraph clientLayer [客户端]
    Desktop["Harvey Desktop (Electron)"]
    WebApp["Harvey Web (/web/full)"]
  end

  subgraph backendLayer [后台服务 - 基于 IC-AI 改造]
    AuthService["Better Auth 认证"]
    PaymentService["Stripe/PayPal 支付"]
    CreditService["积分计量系统"]
    AdminPanel["管理后台"]
    TenantService["多租户服务"]
    SkillService["企业技能包"]
  end

  subgraph dataLayer [数据层]
    PG["PostgreSQL (IC-AI)"]
    SQLite["SQLite (Harvey 本地)"]
  end

  subgraph aiLayer [AI 层]
    ClaudeSDK["Claude Code SDK"]
    CustomModel["Custom Model (BYOK)"]
    Ollama["Ollama (离线)"]
  end

  Desktop -->|"OAuth + API"| AuthService
  WebApp -->|"OAuth + API"| AuthService
  Desktop -->|"积分校验"| CreditService
  Desktop -->|"AI 调用"| ClaudeSDK
  Desktop -->|"AI 调用"| CustomModel
  AuthService --> PG
  PaymentService --> PG
  CreditService --> PG
  TenantService --> PG
  Desktop --> SQLite
  AdminPanel --> TenantService
  AdminPanel --> CreditService
  SkillService --> TenantService
```



---

## 三、分阶段实施计划

### Phase 1：后台搭建 - IC-AI 改造为 Harvey Backend

**目标：** 部署 IC-AI 作为 Harvey 的统一后台，增加多租户和桌面端认证支持。

#### 1.1 多租户扩展

在 IC-AI schema (`src/config/db/schema.postgres.ts`) 新增：

```sql
-- 新增 organization 表
organization (id, name, slug, logoUrl, plan, maxUsers, maxCredits, createdAt, updatedAt)

-- 新增 org_member 表
org_member (id, organizationId, userId, role, joinedAt)

-- 扩展 user 表
ALTER TABLE user ADD COLUMN currentOrgId TEXT REFERENCES organization(id);

-- 扩展 credit 表
ALTER TABLE credit ADD COLUMN organizationId TEXT REFERENCES organization(id);

-- 扩展 order/subscription 表
ALTER TABLE order ADD COLUMN organizationId TEXT REFERENCES organization(id);
ALTER TABLE subscription ADD COLUMN organizationId TEXT REFERENCES organization(id);
```

#### 1.2 桌面端 OAuth 适配

在 IC-AI 新增 API 端点，兼容 Harvey 的 auth 流程：

- `GET /auth/desktop?auto=true` -- 桌面端登录页（返回深链接）
- `POST /api/auth/desktop/exchange` -- 兑换 token（复用 Better Auth session）
- `POST /api/auth/desktop/refresh` -- 刷新 token
- `GET /api/desktop/user/plan` -- 返回订阅+积分信息

**Harvey 侧改动：**

[src/main/lib/config.ts](src/main/lib/config.ts) -- 将 API base URL 改为 IC-AI 后台地址

[src/main/auth-manager.ts](src/main/auth-manager.ts) -- 将所有 `21st.dev` 端点替换为 IC-AI 端点

#### 1.3 积分计量对接

在 IC-AI 积分系统新增 AI Agent 消费场景：

```typescript
// IC-AI: src/shared/models/credit.ts 扩展
enum TransactionScene {
  // 现有...
  AI_AGENT_SESSION = "ai_agent_session",  // 按会话计费
  AI_AGENT_TOKEN = "ai_agent_token",      // 按 token 计费
}
```

在 Harvey API server 层添加积分校验中间件：

[src/main/lib/harvey/openai-api.ts](src/main/lib/harvey/openai-api.ts) -- 在 `/v1/chat/completions` 前校验积分余额，完成后扣减

---

### Phase 2：Harvey 客户端改造 - 断开 21st.dev 依赖

**目标：** Harvey 完全脱离 21st.dev，所有后台服务指向 IC-AI。

#### 2.1 需要替换的 21st.dev 依赖清单


| 文件                                         | 当前依赖                              | 替换为                     |
| ------------------------------------------ | --------------------------------- | ----------------------- |
| `src/main/lib/config.ts`                   | `https://21st.dev`                | IC-AI backend URL（环境变量） |
| `src/main/auth-manager.ts`                 | `/api/auth/desktop/*`             | IC-AI 认证端点              |
| `src/main/lib/auto-updater.ts`             | `cdn.21st.dev`                    | 自建 CDN 或禁用              |
| `src/main/lib/trpc/routers/voice.ts`       | `21st.dev/api/voice/*`            | 本地 Whisper 或自建          |
| `src/main/lib/trpc/routers/chats.ts`       | `21st.dev/api/agents/*`           | IC-AI 对应端点或本地 fallback  |
| `src/main/lib/trpc/routers/claude-code.ts` | `21st.dev/api/auth/claude-code/*` | IC-AI 端点                |
| `src/renderer/lib/remote-trpc.ts`          | `21st.dev` tRPC                   | IC-AI API               |
| `src/renderer/lib/remote-api.ts`           | 远程 teams/chats API                | IC-AI 租户 API            |
| `src/renderer/lib/api-fetch.ts`            | signed fetch to 21st.dev          | IC-AI auth fetch        |
| `src/renderer/index.html`                  | CSP 中 `21st.dev` 域名               | IC-AI 域名                |
| `src/main/index.ts`                        | Cookie domain                     | IC-AI 域名                |
| `package.json`                             | `build.publish.url` CDN           | 自建 CDN                  |


#### 2.2 自动更新系统

两个选择：

- **方案 A**：自建 R2/S3 CDN，修改 `src/main/lib/auto-updater.ts` 中的 feed URL
- **方案 B**：禁用自动更新，企业客户通过内部分发渠道手动更新

#### 2.3 分析系统

- 禁用 PostHog（清空 `POSTHOG_KEY`）
- 或部署自建 PostHog 实例，修改 `POSTHOG_HOST`

---

### Phase 3：企业技能包系统

**目标：** 为每个企业客户预配置定制化的 skills、commands、MCP servers。

#### 3.1 技能包数据结构

在 IC-AI 新增表：

```sql
-- 企业技能包模板
skill_pack (id, name, description, organizationId, createdAt)

-- 技能包内容
skill_pack_item (
  id, skillPackId, type,  -- "command" | "mcp_server" | "env_var"
  name, content,          -- 命令内容 / MCP 配置 JSON / 环境变量
  sortOrder
)
```

#### 3.2 技能包分发机制

Harvey 启动时从 IC-AI 后台拉取当前组织的技能包：

```
GET /api/organization/{orgId}/skill-packs
→ 返回 commands + MCP servers + env vars
```

Harvey 侧写入：

- Commands → `~/.claude/commands/` 或 `.claude/commands/`
- MCP servers → `~/.claude.json` 的 `mcpServers` 字段
- 环境变量 → Claude SDK 启动参数

#### 3.3 工作区预配置

通过 IC-AI 管理后台配置企业的默认工作区：

- 默认项目路径
- 默认 worktree setup 命令（`.1code/worktree.json`）
- 默认 MCP servers
- 默认自定义模型配置

---

### Phase 4：API 网关 & 计费

**目标：** Harvey API server 作为统一网关，所有 AI 调用经过积分计量。

#### 4.1 计费中间件

在 [src/main/lib/harvey/openai-api.ts](src/main/lib/harvey/openai-api.ts) 中：

```
请求流程:
1. 收到 /v1/chat/completions 请求
2. 从 auth header 提取用户身份
3. 调用 IC-AI: GET /api/user/get-user-credits → 检查余额
4. 余额不足 → 返回 402
5. 执行 AI 调用
6. 调用 IC-AI: POST /api/credits/consume → 扣减积分
7. 返回结果
```

#### 4.2 企业 API Key 接入

复用 IC-AI 的 `apikey` 表，Harvey API server 支持两种认证：

- Bearer token（桌面端登录用户）
- API Key（企业 API 调用）

---

### Phase 5：管理后台增强

**目标：** 在 IC-AI 管理后台增加 Harvey 特有功能。

#### 5.1 新增管理页面


| 页面                     | 功能                   |
| ---------------------- | -------------------- |
| `/admin/organizations` | 组织管理（创建、配额、成员）       |
| `/admin/skill-packs`   | 技能包管理（模板编辑、分配给组织）    |
| `/admin/usage`         | AI 使用量仪表盘（按组织/用户/模型） |
| `/admin/models`        | 模型管理（可用模型列表、定价）      |


#### 5.2 企业客户自助面板

在现有 IC-AI settings 页面扩展：

- `/settings/organization` -- 组织设置
- `/settings/members` -- 成员管理
- `/settings/usage` -- 使用量查看
- `/settings/skill-packs` -- 技能配置

---

## 四、开发优先级排序


| 优先级    | 任务                        | 预估工作量  | 前置依赖          |
| ------ | ------------------------- | ------ | ------------- |
| **P0** | Phase 1.2: 桌面端 OAuth 适配   | 3-5 天  | IC-AI 部署      |
| **P0** | Phase 2.1: 替换 21st.dev 依赖 | 3-5 天  | Phase 1.2     |
| **P1** | Phase 1.1: 多租户扩展          | 5-7 天  | IC-AI schema  |
| **P1** | Phase 1.3: 积分计量对接         | 3-5 天  | Phase 1.1     |
| **P1** | Phase 4.1: 计费中间件          | 2-3 天  | Phase 1.3     |
| **P2** | Phase 3: 企业技能包            | 5-7 天  | Phase 1.1     |
| **P2** | Phase 2.2: 自动更新系统         | 2-3 天  | 无             |
| **P3** | Phase 5: 管理后台增强           | 5-10 天 | Phase 1.1 + 3 |
| **P3** | Phase 4.2: API Key 接入     | 2-3 天  | Phase 4.1     |


**最小可行版本（MVP）：** Phase 1.2 + Phase 2.1 = 约 1-2 周
用户可以用 Harvey 桌面端登录 IC-AI 后台，使用自定义模型对话，不再依赖 21st.dev。

**完整企业版：** 全部 Phase = 约 6-8 周

---

## 五、IC-AI 部署清单

IC-AI 需要先部署运行，作为 Harvey 的后台服务：

1. PostgreSQL 数据库（Docker 或云服务）
2. IC-AI Next.js 应用（Vercel/Docker）
3. Stripe 账号 + webhook 配置
4. 环境变量配置（见 `.env.example`）
5. 域名（如 `api.harvey.dev`）

---

## 六、不需要修改的部分

以下 Harvey 功能保持不变：

- Claude Code SDK 集成（本地执行，不依赖外部服务）
- 本地 SQLite 数据库（projects/chats/sub_chats）
- tRPC 本地通信（Electron IPC）
- MCP 协议支持
- Git worktree 隔离
- 离线模式（Ollama）
- 自定义模型 BYOK
- UI 组件和主题系统

