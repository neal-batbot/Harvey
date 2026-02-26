---
name: Harvey 验收测试实施
overview: 基于现有测试文件骨架，补全所有缺失的验收用例，修复 installEnvVar 幂等缺陷，并在 package.json 添加测试脚本。现有 7 个测试文件 + 1 个 helper 已有基础框架，需要增强覆盖面并修复已知 bug。
todos:
  - id: fix-env-append
    content: 修复 skill-packs.ts installEnvVar 重复追加问题：改为读取->检查->不重复才追加
    status: completed
  - id: test-infra
    content: 确认目录结构已就绪，验证 package.json test scripts 存在
    status: completed
  - id: test-no-21st
    content: 增强 no-21st-dep.test.ts：添加 config.ts/auto-updater.ts/main.ts 配置验证用例
    status: completed
  - id: test-tenant
    content: 补充 tenant-isolation.test.ts：添加 T1.3/T1.4/T1.5/T1.7 + DB schema 验证
    status: completed
  - id: test-oauth
    content: 补充 desktop-auth.test.ts：添加 T2.5 refresh 成功/T2.7 plan 查询/T2.10 非法 token
    status: completed
  - id: test-credit
    content: 补充 credit-consume.test.ts 可观测性 + credit-gateway.test.ts T4.5/T4.6/T4.7
    status: completed
  - id: test-skill
    content: 补充 skill-packs.test.ts：T5.3 非成员 403 + T5.8 目录无权限
    status: completed
  - id: test-admin
    content: 补充 admin-api.test.ts：未认证 401/slug 唯一/分 org 聚合
    status: completed
  - id: test-scripts
    content: 确认 package.json 中 test:devkit/test:harvey-api/test:all 脚本正确
    status: completed
isProject: false
---

# Harvey 验收测试方案实施

## 现状分析

测试目录 `tests/` 已存在，包含 7 个测试文件和 1 个 helper。但当前测试用例覆盖不完整，计划中要求的多个关键用例缺失。以下按每个 todo 逐项分析差距和实施方案。

## Todo 1: test-infra - 目录 + bun test 配置

**现状**: `tests/devkit/` 和 `tests/harvey-api/` 目录已存在，`tests/helpers/devkit.ts` 已有 `describeWithEnv`、`devkitFetch` 等工具函数。

**需要做**:

- 目录已就绪，无需创建
- 需要在 `package.json` 的 `scripts` 中确认 test:devkit/test:harvey-api/test:all 脚本存在（与 todo test-scripts 合并）

## Todo 2: test-tenant - 多租户测试

**现状**: [tests/devkit/tenant-isolation.test.ts](tests/devkit/tenant-isolation.test.ts) 有 3 个用例 (T1.1, T1.2, T1.6)

**缺失用例** (需补充):

- T1.3 角色控制：admin vs member 对 `/api/admin/organizations` 的访问
- T1.4 跨组织切换：更新 `currentOrgId` 后查询切换
- T1.5 伪造 orgId header 返回 403
- T1.7 非 admin 调 `/api/admin/usage` 返回 403
- DB 层验证：schema 中 `organizationId` 字段存在性断言（静态代码扫描）

**关键实现**: 使用 `devkitFetch` + 环境变量中的 `HARVEY_TEST_SUPER_ADMIN_USER_ID` / `HARVEY_TEST_MEMBER_USER_ID`

## Todo 3: test-oauth - 桌面 OAuth 测试

**现状**: [tests/devkit/desktop-auth.test.ts](tests/devkit/desktop-auth.test.ts) 有 5 个用例 (T2.2, T2.3, T2.6, T2.8, T2.9)

**缺失用例** (需补充):

- T2.1 createDesktopAuthCode 验证（直接导入函数测试，需 DB 连接）—— 改为通过 API 触发
- T2.5 refresh 成功链路（需要真实 token 先 exchange）
- T2.7 `/api/desktop/user/plan` 查询（用 x-desktop-token header）
- T2.10 非法 token 格式调 `/api/desktop/user/plan` 返回 401
- token 签名/验证纯函数测试（`signDesktopToken` + `verifyDesktopToken`，因为这些是纯 HMAC 函数，无需 DB）

**实现要点**: 

- token 纯函数测试可以直接 import `signDesktopToken`/`verifyDesktopToken`，但这些依赖 `envConfigs.auth_secret`，需要 Harvey DevKit 的 module resolution。
- 所以 token 测试用 HTTP API 端到端方式：先 exchange 获取 token，再用 token 调 plan 接口。
- 需要 `HARVEY_TEST_DESKTOP_AUTH_CODE` 环境变量（一次性 code，由测试前手动或 seed 脚本生成）

## Todo 4: test-no-21st - 21st.dev 扫描 + CSP

**现状**: [tests/harvey-api/no-21st-dep.test.ts](tests/harvey-api/no-21st-dep.test.ts) 有 2 个用例（grep + CSP），已相当完善

**需补充**:

- 配置验证：检查 `src/main/lib/config.ts` 中 fallback 包含 `harvey.dev`
- 检查 `src/main/lib/auto-updater.ts` 中 CDN_BASE 包含 `harvey.dev`
- 检查 `src/main/windows/main.ts` 中 trusted 数组包含 `"harvey.dev"`

## Todo 5: test-credit - 积分计量

**现状**: 

- [tests/devkit/credit-consume.test.ts](tests/devkit/credit-consume.test.ts) 有 2 个用例 (T4.1, T4.2)
- [tests/harvey-api/credit-gateway.test.ts](tests/harvey-api/credit-gateway.test.ts) 有 1 个用例（402 不打上游）

**缺失用例** (需补充):

credit-consume.test.ts:

- T4.3 FIFO 过期优先（需在 DevKit 中 grant 两笔不同过期时间的 credits）
- 可观测性验证：consume 后查询 credit 记录中的 `transactionScene`、`consumedDetail`、`metadata`

credit-gateway.test.ts:

- T4.5 上游成功扣费：mock Claude/上游成功 -> consumeCredits 被调用
- T4.6 上游错误不扣费：mock 上游失败 -> consumeCredits 不被调用
- T4.7 `HARVEY_CREDIT_CHECK=false` 时绕过检查
- 并发验证（T4.8/T4.9 需要真实 PG，放在 devkit 集成测试中）

**实现要点**: `credit-gateway.test.ts` 用 `Bun.serve()` mock DevKit 服务器，控制 `/api/user/get-user-credits` 和 `/api/credits/consume` 的返回，然后验证 Harvey API server 行为。

## Todo 6: test-skill - 技能包

**现状**: [tests/devkit/skill-packs.test.ts](tests/devkit/skill-packs.test.ts) 有 4 个用例 (T5.1, T5.2, T5.4-T5.7 合并)

**缺失用例**:

- T5.3 非成员访问 403
- T5.8 目录无权限不 crash
- T5.7 幂等中的 env_var 去重验证（当前测试会因 `installEnvVar` bug 而失败——与 fix-env-append todo 关联）

**注意**: 当前 T5.7 幂等测试已包含 `expect(occurrences).toBe(1)` 断言，但 `installEnvVar` 用 `appendFile`，两次 sync 后会有 2 个 `ENV_TEST=1`。这将暴露 bug，需 fix-env-append 先修复。

## Todo 7: test-admin - 管理后台

**现状**: [tests/devkit/admin-api.test.ts](tests/devkit/admin-api.test.ts) 有 3 个用例（RBAC 矩阵、usage 聚合、缺字段 400）

**缺失用例**:

- 未认证调用返回 401
- slug 唯一性冲突
- 分 org 用量聚合 vs 全局聚合对比

## Todo 8: test-scripts - package.json 脚本

**现状**: `package.json` 已有 `test:devkit`、`test:harvey-api`、`test:e2e`、`test:all` 脚本

**需要做**: 确认已有即可，无需修改

## Todo 9: fix-env-append - installEnvVar 幂等修复

**文件**: [src/main/lib/harvey/skill-packs.ts](src/main/lib/harvey/skill-packs.ts) 第 69-73 行

**当前代码**:

```typescript
async function installEnvVar(item: SkillPackItem) {
  const envPath = path.join(os.homedir(), ".claude", "harvey.env")
  await ensureDir(path.dirname(envPath))
  await fs.appendFile(envPath, `${item.content}\n`)
}
```

**修复方案**: 改为"读取 -> 检查是否已包含 -> 不重复才追加"模式：

```typescript
async function installEnvVar(item: SkillPackItem) {
  const envPath = path.join(os.homedir(), ".claude", "harvey.env")
  await ensureDir(path.dirname(envPath))
  const line = item.content.trim()
  let existing = ""
  try { existing = await fs.readFile(envPath, "utf-8") } catch {}
  const lines = existing.split("\n").map(l => l.trim())
  if (!lines.includes(line)) {
    await fs.appendFile(envPath, `${line}\n`)
  }
}
```

---

## 执行顺序

1. **fix-env-append** (先修 bug，否则 skill-packs 幂等测试会失败)
2. **test-infra** (确认目录 + package.json scripts)
3. **test-no-21st** (纯文件扫描，无外部依赖，最快验证)
4. **test-tenant** (补充缺失用例)
5. **test-oauth** (补充缺失用例)
6. **test-credit** (补充 gateway 和 consume 用例)
7. **test-skill** (补充非成员/权限/幂等)
8. **test-admin** (补充 401/slug 唯一/聚合)
9. **test-scripts** (确认 package.json)

