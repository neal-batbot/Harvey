# Harvey OpenAI-Compatible API

Harvey wraps 1Code's Claude Code execution pipeline and exposes OpenAI-compatible endpoints.

## Run (dev)

```bash
bun run harvey:api:dev
```

Core-service mode (enables `/api/trpc`):

```bash
bun run harvey:api:core:dev
```

Environment variables:

- `HARVEY_API_PORT` API port (default in script: `8787`)
- `HARVEY_API_ONLY=1` run as API gateway process without desktop window
- `HARVEY_DEFAULT_MODEL` optional model value exposed to OpenAI-compatible clients
- `HARVEY_WORKSPACE_ROOT` tenant workspace root (default: `<repo>/storage/tenants`)
- `HARVEY_SDK_MODULE` optional custom SDK adapter module path (must export `authorizeHarveyRequest` or default)
- `USE_CORE_SERVICE=true` enable core-service-backed tRPC endpoint (`/api/trpc`)

Request headers:

- `x-tenant-id` required
- `x-user-id` optional

Tenant workspace path is resolved as:

`$HARVEY_WORKSPACE_ROOT/<tenant_id>/workspace`

## Endpoints

- `GET /health`
- `POST /api/trpc/*` (enabled when `USE_CORE_SERVICE=true`)
- `GET /web` (enabled when `USE_CORE_SERVICE=true`, built-in web playground)
- `GET /core/capabilities` (enabled when `USE_CORE_SERVICE=true`)
- `POST /core/session` (enabled when `USE_CORE_SERVICE=true`)
- `GET /core/history?sub_chat_id=...` (enabled when `USE_CORE_SERVICE=true`)
- `POST /core/chat/stream` (enabled when `USE_CORE_SERVICE=true`, SSE stream of unified events)
- `POST /core/chat/cancel` (enabled when `USE_CORE_SERVICE=true`)
- `GET /v1/models`
- `POST /v1/chat/completions`
- `POST /v1/responses`
- `POST /v1/chat/cancel`
- `GET /v1/chat/messages?sub_chat_id=...`

## Notes

- User text and image input is forwarded into Claude Code workflow.
- Images support both `data:` URLs and remote `http/https` image URLs.
- Workspace search/analysis is performed by Claude tools in the fixed tenant filesystem.
- Tool execution remains internal; API responses are OpenAI-compatible payloads.
