# Harvey SaaS Gate Acceptance

This file is the release gate checklist for SaaS-control-layer milestones.
Rule: do not start the next milestone until the current one is checked.

## Milestone 0 - Baseline

- [ ] `GET /api/health` on devkit returns `200`
- [ ] `GET /health` on core API returns `200` (if core API is started)
- [ ] Unauthorized checks return expected `401`:
- [ ] `GET /api/user/organizations`
- [ ] `POST /api/user/switch-organization`
- [ ] `GET /api/user/credits/history`
- [ ] `GET /api/admin/organizations`
- [ ] Internal-header checks return expected `200`:
- [ ] `GET /api/user/organizations` with `organizations.length >= 2`
- [ ] `GET /api/user/credits/history` with records
- [ ] Smoke script passed: `bun run saas:smoke:m0m1`

## Milestone 1 - Tenant Isolation

- [ ] Credits history is filtered by current/requested organization
- [ ] Credits history records include `organizationId` for validation
- [ ] Switching to a non-member organization returns `403`
- [ ] Consume credits enforces org membership (`403` for non-member org)
- [ ] Consume credits returns `400` when no organization context is available
- [ ] Electron settings organization tab shows real org list and refreshes history after switch

## Milestone 2 - RBAC

- [ ] `/api/admin/*` routes enforce permission checks server-side
- [ ] Unauthorized admin access returns `401`
- [ ] Authenticated but unauthorized admin access returns `403`
- [ ] Admin credits read/grant endpoints validated
- [ ] Admin plans read/write endpoints validated (`/api/admin/plans`)
- [ ] Organization plan mutation requires `admin.plans.write`

## Milestone 3 - Audit

- [ ] `audit_event` table exists and stores core actions
- [ ] Audit records include actor, organization, action, metadata
- [ ] `GET /api/audit/events` pagination and permission checks validated
- [ ] Audit boundary behavior fixed: `page=0 -> page=1`, `limit>100 -> limit=100`
- [ ] Admin UI supports org/action/actor filters for audit browsing

## Milestone 4 - Plan/Entitlements (No Payment)

- [ ] Plan/subscription or org_plan models are usable without payment coupling
- [ ] `GET /api/organization/entitlements` returns stable schema
- [ ] Credits consume enforces entitlement policy
- [ ] Plan changes are audited

## Milestone 5 - Payment

- [ ] Stripe checkout and webhook flow grant credits once (idempotent)
- [ ] Alipay via Stripe for CNY one-time flow works when account capability is enabled
- [ ] PayPal/Creem provider modules remain configurable and route-compatible
- [ ] Dev replay idempotency smoke passes: `bun run saas:smoke:m5`
- [ ] Checkout API under internal auth is non-5xx for valid org (provider not configured may return 4xx business error)
- [ ] Checkout rejects non-member `organizationId` with `403`
- [ ] Renewal replay idempotency passes (same `transactionId` only creates one order + one credit)
