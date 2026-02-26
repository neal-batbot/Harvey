# Enterprise / SaaS Domain

API gateway, tenants, credits, web mode.

## Boundaries


| Layer   | Location                               | Purpose                         |
| ------- | -------------------------------------- | ------------------------------- |
| Types   | `packages/protocol/`                   | Tenant, workspace types         |
| Service | `packages/core-service/`               | Session orchestration           |
| Runtime | `src/main/lib/harvey/openai-api.ts`    | HTTP server, /api/trpc, /core/* |
| UI      | Web playground (embedded), 5173 client | Chat UI in web mode             |


## Key Files

- `src/main/lib/harvey/openai-api.ts` (1491L)
- `src/main/lib/harvey/sdk-adapter.ts`
- `src/main/lib/harvey/project-runtime.ts`
- `packages/core-service/`
- `src/main/lib/harvey/web-playground.ts`

## Allowed Edges

- openai-api → core-service, sdk-adapter
- Web UI → HTTP tRPC, /core/* endpoints
- No packages → src/

