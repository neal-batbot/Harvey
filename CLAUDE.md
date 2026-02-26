<!-- OPENSPEC:START -->
# OpenSpec Instructions

These instructions are for AI assistants working in this project.

Always open `@/openspec/AGENTS.md` when the request:
- Mentions planning or proposals (words like proposal, spec, change, plan)
- Introduces new capabilities, breaking changes, architecture shifts, or big performance/security work
- Sounds ambiguous and you need the authoritative spec before coding

Use `@/openspec/AGENTS.md` to learn:
- How to create and apply change proposals
- Spec format and conventions
- Project structure and guidelines

Keep this managed block so 'openspec update' can refresh the instructions.

<!-- OPENSPEC:END -->

# Harvey

Local-first Electron desktop app for AI code assistance. Chat sessions linked to local projects; Claude in Plan/Agent mode; real-time tool execution.

## Commands

```bash
bun run dev              # Electron + hot reload
bun run build            # Compile
bun run package:mac      # macOS DMG + ZIP
bun run db:generate      # Drizzle migrations
bun run db:push          # Push schema (dev)
```

## Map

| Topic | Location |
|-------|----------|
| Architecture | [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md) |
| Conventions | [docs/design-docs/core-beliefs.md](docs/design-docs/core-beliefs.md) |
| Agents map | [AGENTS.md](AGENTS.md) |
| First install debug | [docs/runbook/first-install.md](docs/runbook/first-install.md) |
| Release | [docs/runbook/release.md](docs/runbook/release.md) |
| Debug protocol | [docs/runbook/debug-protocol.md](docs/runbook/debug-protocol.md) |

## Key Patterns

- **tRPC** for main↔renderer (trpc-electron)
- **Jotai** for UI state; **Zustand** for sub-chat tabs; **React Query** for server state
- **Drizzle + SQLite** at `{userData}/data/agents.db`
- **Claude**: dynamic import `@anthropic-ai/claude-code`; Plan/Agent modes; stream via `claude.onMessage`

## Important Files

- `src/main/lib/db/schema/index.ts` — Drizzle schema
- `src/renderer/features/agents/main/active-chat.tsx` — Main chat
- `src/main/lib/trpc/routers/claude.ts` — Claude SDK integration
