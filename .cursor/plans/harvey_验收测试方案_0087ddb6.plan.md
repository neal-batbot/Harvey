---
name: Harvey 验收测试方案
overview: 为 Harvey 企业版规划中已完成的 6 个 Phase（多租户、桌面 OAuth、替换 21st.dev、积分计量、技能包、管理后台）制定一套完整的、可执行、可自动化的验收测试方案，包含测试文件路径、用例描述、环境配置和回归自动化。
todos:
  - id: test-infra
    content: 创建 tests/devkit/ 和 tests/harvey-api/ 目录结构，配置 bun test 路径
    status: pending
  - id: test-tenant
    content: 编写 tenant-isolation.test.ts：组织隔离、跨 org 拒绝、角色控制、负向安全用例
    status: pending
  - id: test-oauth
    content: 编写 desktop-auth.test.ts：exchange/refresh/防重放/过期/token 兼容性
    status: pending
  - id: test-no-21st
    content: 编写 no-21st-dep.test.ts：自动化 grep 扫描 + CSP 验证
    status: pending
  - id: test-credit
    content: 编写 credit-consume.test.ts + credit-gateway.test.ts：正常扣费/余额不足/并发/幂等/可观测性
    status: pending
  - id: test-skill
    content: 编写 skill-packs.test.ts：CRUD + 客户端分发写入 + 幂等 + 权限异常
    status: pending
  - id: test-admin
    content: 编写 admin-api.test.ts：RBAC 矩阵 + 用量聚合 + 组织 CRUD
    status: pending
  - id: test-scripts
    content: 在 package.json 添加 test:devkit / test:harvey-api / test:all 脚本
    status: pending
  - id: fix-env-append
    content: 修复 skill-packs.ts installEnvVar 重复追加问题（幂等写入）
    status: pending
isProject: false
---

# Harvey 企业版验收执行清单

## 0) 准备与环境（可在本聊天执行）

- 明确执行环境：local / staging / prod（本清单默认为 staging + 真实 PostgreSQL）
- 启动依赖服务：Harvey DevKit、Harvey API、PostgreSQL
- 配置环境变量：`MAIN_VITE_HARVEY_BACKEND_URL`、`HARVEY_API_PORT`
- 准备测试组织/账号：OrgA、OrgB、U1、U2，分别绑定角色（admin/member）
- 定义数据隔离策略：每次运行使用唯一前缀或 teardown 清理
- 记录基线：当前版本号、提交 SHA、测试负责人
- 如需在本聊天执行：确认目标环境与依赖已就绪

## 1) 多租户验收（DevKit）

**测试文件**：`tests/devkit/tenant-isolation.test.ts`

- T1.1 组织隔离：U1 调 `/api/user/get-user-credits` 仅返回 OrgA credits
- T1.2 跨 org 访问拒绝：U1 调 `/api/organization/{orgB}/skill-packs` 返回 403
- T1.3 角色控制：org admin 可 POST `/api/admin/organizations`，member 返回 403
- T1.4 跨组织切换：更新 `currentOrgId` 后资源查询切换到新 org
- T1.5 伪造 orgId header：返回 403
- T1.6 复用其他 org API Key：返回 403
- T1.7 非 admin 调 `/api/admin/usage`：返回 403
- DB 验证：`organizationId` 字段、FK 行为、联合索引存在

## 2) 桌面端 OAuth 验收（DevKit + Harvey）

**测试文件**：`tests/devkit/desktop-auth.test.ts`

- T2.1 创建 auth code（32 字符，10 分钟有效）
- T2.2 exchange 成功返回 token + refreshToken + user
- T2.3 同一 code 第二次 exchange 401
- T2.4 过期 code exchange 401
- T2.5 refresh 正常返回新 token/refreshToken
- T2.6 过期 refreshToken 返回 401
- T2.7 `/api/desktop/user/plan` 返回 `{email, plan, status, credits}`
- T2.8 空 code 返回 400
- T2.9 空 refreshToken 返回 400
- T2.10 非法 token 返回 401
- Harvey 侧：mock `getApiUrl()`，`exchangeCode` 后 `getValidToken()` 非空

## 3) 替换 21st.dev 验收（Harvey API + Renderer）

**测试文件**：`tests/harvey-api/no-21st-dep.test.ts`

- 代码 grep：`rg "21st\.dev" src/` 仅允许 `src/main/index.ts`
- CSP 检查：`connect-src` 包含 `harvey.dev` 且不含 `21st.dev`
- 断网黑洞（staging 手动）：hosts 指向 127.0.0.1，登录与对话正常，无 21st.dev 请求
- 配置验证：`getApiUrl()`、CDN base、trusted domains

## 4) 积分计量验收（DevKit + Harvey API）

**测试文件**：`tests/devkit/credit-consume.test.ts`、`tests/harvey-api/credit-gateway.test.ts`

- T4.1 credits 充足：remaining = 90
- T4.2 credits 不足：返回 402
- T4.3 FIFO 过期优先：先扣 A
- T4.4 余额不足不打上游：返回 402 且未调用 Claude SDK
- T4.5 上游成功扣费：`consumeCredits` 调用 1 次
- T4.6 上游错误不扣费：`consumeCredits` 不调用
- T4.7 `HARVEY_CREDIT_CHECK=false`：不检查
- 并发验证：10 并发不负数，超额并发按比例 402
- 可观测性：`credit` 记录字段完整（userId、organizationId、transactionScene、metadata）

## 5) 技能包验收（DevKit + Harvey）

**测试文件**：`tests/devkit/skill-packs.test.ts`

- T5.1 创建 skill pack + items
- T5.2 查询 org 技能包排序正确
- T5.3 非成员访问 403
- T5.4 command 写入：`~/.claude/commands/harvey/{pack}/{name}.md`
- T5.5 mcp_server 写入：`~/.claude.json` 存在 mcpServers
- T5.6 env_var 写入：`~/.claude/harvey.env` 包含内容
- T5.7 幂等：二次 sync 不重复追加
- T5.8 目录无权限：不 crash，warn 日志
- 已知缺陷修复验证：`installEnvVar` 幂等写入

## 6) 管理后台验收（DevKit）

**测试文件**：`tests/devkit/admin-api.test.ts`

- RBAC：super_admin/admin 200，org admin/member 403，未认证 401
- 用量聚合：按 org 与全局聚合正确
- 数值一致性：`totalConsumed` 正确
- 组织管理：创建 org、缺字段 400、slug 唯一

## 7) 最小自动化回归套件（可在本聊天执行）

- `bun test`（单元 + 类型）
- `bun test tests/harvey-api/no-21st-dep.test.ts`
- `bun test tests/devkit/`
- `bun test tests/harvey-api/`
- `node scripts/web-chat-smoke.mjs`

## 7.1 本聊天执行记录

- 运行时间：
- 执行人：
- 执行环境：
- 关键命令输出已记录（失败原因/日志路径）

## 8) 验收结论

- 记录未通过项与原因
- 记录是否满足“一句话验收标准”

