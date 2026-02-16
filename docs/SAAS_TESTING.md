# SaaS Milestone Testing Guide

## Prerequisites

1. Start devkit:

```bash
cd /Users/neal/Downloads/AI-agent-project/Harvey-DevKit
pnpm dev
```

2. Optional start core API gateway:

```bash
cd /Users/neal/Downloads/AI-agent-project/Harvey
bun run harvey:api:core:dev
```

3. Seed dev data (idempotent):

```bash
cd /Users/neal/Downloads/AI-agent-project/Harvey-DevKit
pnpm saas:seed:v1
```

If payment APIs fail with missing Stripe SDK, install dependencies once:

```bash
cd /Users/neal/Downloads/AI-agent-project/Harvey-DevKit
pnpm install
```

4. Export internal test headers:

```bash
export HARVEY_INTERNAL_API_KEY=dev-internal-key
export HARVEY_DEVKIT_USER_ID=dev-user-001
export HARVEY_DEVKIT_MEMBER_USER_ID=dev-user-002
export HARVEY_DEVKIT_ORG_ID=dev-org-001
```

5. Tenant protocol for v1 contract:

```bash
# preferred
x-organization-id: <org_id>

# compatibility
x-tenant-id: <org_id>
```

## Automated smoke

Run:

```bash
cd /Users/neal/Downloads/AI-agent-project/Harvey
bun run saas:smoke:m0m1
```

With mutation checks enabled:

```bash
SAAS_RUN_MUTATION=true bun run saas:smoke:m0m1
```

Payment milestone (M5) idempotency smoke:

```bash
SAAS_PAYMENT_TEST_ORG_ID=dev-org-001 bun run saas:smoke:m5
```

Project runtime smoke (DevKit -> Harvey proxy):

```bash
cd /Users/neal/Downloads/AI-agent-project/Harvey-DevKit
DEVKIT_BASE_URL=http://localhost:3000 node scripts/smoke-project-runtime.mjs
```

## Manual checks

1. Open `http://localhost:3000/sign-in`, verify sign-in/sign-up page works.
2. Open `http://localhost:3000/admin`, verify organizations can load.
3. In desktop app settings, open Organization tab and switch organization.
4. Verify credits history changes after organization switch and no cross-org bleed.
5. Workspace quota checks:
   - `GET /api/organization/workspaces/summary` returns current `policy/used/limit`.
   - For enterprise member with `workspaceLimit=2`, creating the 3rd project returns quota error.
   - Delete one project, then create again should pass (release succeeded).
