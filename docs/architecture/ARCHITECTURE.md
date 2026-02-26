# Harvey Architecture

Top-level map of business domains and layered structure. Enforced mechanically via linters and structural tests.

## Domain Model

Each business domain follows the layered stack: **Types → Config → Repo → Service → Runtime → UI**

```mermaid
graph TB
  subgraph layers [Layer Stack]
    Types[Types]
    Config[Config]
    Repo[Repo]
    Service[Service]
    Runtime[Runtime]
    UI[UI]
  end
  Types --> Config --> Repo --> Service --> Runtime --> UI
  Providers[Providers] -.->|cross-cutting| Service
  Providers -.->|cross-cutting| UI
```

### Five Business Domains

| Domain | Key Files | Description |
|--------|-----------|--------------|
| **Chat** | `features/agents/`, `trpc/routers/chats.ts`, `trpc/routers/claude.ts` | Messages, streaming, sub-chats, slash commands |
| **Projects** | `features/sidebar/`, `lib/db/`, `trpc/routers/projects.ts` | Folders, worktrees, git operations |
| **Auth** | `auth-manager.ts`, `auth-store.ts`, `lib/oauth.ts` | OAuth, credentials, multi-account |
| **Claude Integration** | `lib/claude/`, `lib/ollama/`, `lib/mcp-auth.ts` | SDK, tools, MCP, Ollama fallback |
| **Enterprise/SaaS** | `lib/harvey/`, `packages/core-service/` | API gateway, tenants, credits, web mode |

## Layer Mapping

| Layer | Location | Purpose |
|-------|----------|---------|
| Types | `src/shared/`, `packages/protocol/` | Zod schemas, TS types, shared contracts |
| Config | `src/main/lib/config.ts` | Environment vars, feature flags |
| Repo | `src/main/lib/db/`, DevKit API calls | Data access (SQLite, external APIs) |
| Service | `src/main/lib/*/` (non-trpc) | Business logic orchestration |
| Runtime | `src/main/lib/trpc/routers/`, `src/main/index.ts` | IPC/HTTP handlers, tRPC procedures |
| UI | `src/renderer/features/*/` | React components, atoms, stores |
| Providers | `src/renderer/contexts/`, `src/renderer/lib/trpc.ts` | Cross-cutting: auth, tRPC, platform |

## Boundary Rules

### Allowed Edges

- UI → Providers (tRPC client, auth context, platform utils)
- UI → Types (shared types only, via `src/shared/` or re-exported through Providers)
- Runtime → Service → Repo → Config → Types
- Packages → no imports from `src/`

### Disallowed Edges

- **ARCH-001**: `src/renderer/**` MUST NOT import from `src/main/**` (exception: `import type { AppRouter }` for tRPC)
- **ARCH-002**: `src/main/lib/db/**` MUST NOT import from `src/main/lib/harvey/**` or `src/main/lib/trpc/**`
- **ARCH-003**: `packages/**` MUST NOT import from `src/**`

### Provider Contracts

- Auth: `getDesktopApi()`, `auth-manager` via IPC
- tRPC: `trpc.createClient()`, `createRuntimeLinks()` - UI talks to backend only via tRPC
- Platform: `isDesktopApp()`, `getPlatform()` from `lib/utils/platform.ts`

## Per-Domain Documentation

- [domain-chat.md](./domain-chat.md)
- [domain-projects.md](./domain-projects.md)
- [domain-auth.md](./domain-auth.md)
- [domain-claude.md](./domain-claude.md)
- [domain-enterprise.md](./domain-enterprise.md)
