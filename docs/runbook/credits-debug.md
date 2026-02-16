# Credits Debug Runbook

## Required Invariants

- Tenant key = `organizationId`
- Preferred header = `x-organization-id`
- Compatibility header = `x-tenant-id`

## Check Current Balance

```bash
curl --noproxy '*' -X POST http://localhost:3000/api/user/get-user-credits \
  -H 'x-harvey-internal-key: dev-internal-key' \
  -H 'x-harvey-user-id: dev-user-001' \
  -H 'x-organization-id: dev-org-001'
```

## Check History

```bash
curl --noproxy '*' 'http://localhost:3000/api/user/credits/history?page=1&limit=20&organizationId=dev-org-001' \
  -H 'x-harvey-internal-key: dev-internal-key' \
  -H 'x-harvey-user-id: dev-user-001'
```

## Consume Simulation

```bash
curl --noproxy '*' -X POST http://localhost:3000/api/credits/consume \
  -H 'content-type: application/json' \
  -H 'x-harvey-internal-key: dev-internal-key' \
  -H 'x-harvey-user-id: dev-user-001' \
  -H 'x-organization-id: dev-org-001' \
  -d '{"credits":1,"scene":"ai_agent_session"}'
```

## Expected Errors

- `400`: missing org context
- `403`: not org member
- `402`: insufficient credits

