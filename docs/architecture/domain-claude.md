# Claude Integration Domain

SDK, tools, MCP, Ollama fallback.

## Boundaries

| Layer | Location | Purpose |
|-------|----------|---------|
| Types | `packages/protocol/` | Stream events, capabilities |
| Service | `src/main/lib/claude/`, `lib/ollama/` | SDK integration |
| Runtime | `src/main/lib/trpc/routers/claude.ts` | tRPC streaming, tool execution |
| UI | Tool renderers in `features/agents/ui/` | Diff view, preview, tool output |

## Key Files

- `src/main/lib/trpc/routers/claude.ts` (3026L, tech debt)
- `src/main/lib/claude/`
- `src/main/lib/ollama/`
- `src/main/lib/mcp-auth.ts`
- `packages/protocol/`, `packages/host-adapter/`

## Allowed Edges

- Runtime → Claude SDK, Ollama, MCP
- UI → tRPC subscriptions for stream
- No UI → Claude SDK or MCP directly
