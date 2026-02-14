# SaaS Milestone Testing Guide

## Prerequisites

1. Start devkit:

```bash
cd /Users/neal/Downloads/AI-agent-project/Harvey/harvey-devkit
npm run dev
```

2. Optional start core API gateway:

```bash
cd /Users/neal/Downloads/AI-agent-project/Harvey
bun run harvey:api:core:dev
```

3. Seed dev data (idempotent):

```bash
cd /Users/neal/Downloads/AI-agent-project/Harvey/harvey-devkit
npm run seed:dev
```

If payment APIs fail with missing Stripe SDK, install dependencies once:

```bash
cd /Users/neal/Downloads/AI-agent-project/Harvey/harvey-devkit
npm install
```

4. Export internal test headers:

```bash
export HARVEY_INTERNAL_API_KEY=dev-internal-key
export HARVEY_DEVKIT_USER_ID=dev-user-001
export HARVEY_DEVKIT_MEMBER_USER_ID=dev-user-002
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

## Manual checks

1. Open `http://localhost:3000/sign-in`, verify sign-in/sign-up page works.
2. Open `http://localhost:3000/admin`, verify organizations can load.
3. In desktop app settings, open Organization tab and switch organization.
4. Verify credits history changes after organization switch and no cross-org bleed.
