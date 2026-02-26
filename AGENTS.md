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

# Harvey Agents Map

This file is the **table of contents**. Follow pointers to deeper sources of truth.

## Quick Start

- **Commands**: [CLAUDE.md](CLAUDE.md) (bootstrap, ~80 lines)
- **Architecture**: [docs/architecture/ARCHITECTURE.md](docs/architecture/ARCHITECTURE.md)
- **Core principles**: [docs/design-docs/core-beliefs.md](docs/design-docs/core-beliefs.md)
- **Quality state**: [docs/QUALITY_SCORE.md](docs/QUALITY_SCORE.md)
- **Tech debt**: [docs/exec-plans/tech-debt-tracker.md](docs/exec-plans/tech-debt-tracker.md)

## Spec-Driven Changes

For proposals, breaking changes, architecture shifts:

- **OpenSpec workflow**: [openspec/AGENTS.md](openspec/AGENTS.md)
- **Project conventions**: [openspec/project.md](openspec/project.md)
- **Active changes**: run `openspec list`
- **Specs**: run `openspec list --specs`

## Domain Entry Points

| Domain | Doc | Key Code |
|--------|-----|----------|
| Chat | [domain-chat.md](docs/architecture/domain-chat.md) | `features/agents/`, `trpc/routers/chats.ts`, `trpc/routers/claude.ts` |
| Projects | [domain-projects.md](docs/architecture/domain-projects.md) | `lib/db/`, `trpc/routers/projects.ts` |
| Auth | [domain-auth.md](docs/architecture/domain-auth.md) | `auth-manager.ts`, `auth-store.ts` |
| Claude | [domain-claude.md](docs/architecture/domain-claude.md) | `lib/claude/`, `lib/ollama/`, MCP |
| Enterprise | [domain-enterprise.md](docs/architecture/domain-enterprise.md) | `lib/harvey/`, `packages/core-service/` |

## Linting and Tests

```bash
bun run lint:arch        # Dependency direction
bun run lint:boundaries  # Boundary parsing (Zod)
bun run lint:taste       # Style invariants
bun run lint:all         # All linters
bun run gc:scan          # Entropy / debt scan
```

Structural tests: `tests/architecture/`

## Design Docs Index

[docs/design-docs/index.md](docs/design-docs/index.md) — catalogue of all design documents

## Runbooks

- [dev-startup](docs/runbook/dev-startup.md) — how to start Harvey + DevKit
- [auth-debug](docs/runbook/auth-debug.md)
- [credits-debug](docs/runbook/credits-debug.md)
- [debug-protocol](docs/runbook/debug-protocol.md) — structured logging for agents

## Security and Reliability

- [docs/SECURITY.md](docs/SECURITY.md) — security invariants
- [docs/RELIABILITY.md](docs/RELIABILITY.md) — platform reliability rules
