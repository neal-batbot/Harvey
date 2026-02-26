# Tech Debt Tracker

Known debt items from architecture scan. Address via targeted refactors; use `gc:scan` to find new deviations.

## High Priority

| Item | Location | Target |
|------|----------|--------|
| active-chat.tsx | `src/renderer/features/agents/main/active-chat.tsx` | 7475 lines → split into 5+ files, each <500 |
| claude.ts | `src/main/lib/trpc/routers/claude.ts` | 3026 lines → extract SDK adapter, stream handler, MCP config |
| openai-api.ts | `src/main/lib/harvey/openai-api.ts` | 1491 lines → extract route handlers per domain |

## Medium Priority

| Item | Location | Target |
|------|----------|--------|
| console.* calls | `src/main/`, `src/renderer/` | 895 calls → migrate to structured `[TAG]` format |
| Renderer→main imports | `agents-content.tsx`, `index.ts` | 2 non-type imports → move via shared or tRPC |
| "use client" directives | Electron renderer | Remove Next.js leftovers (agents-content.tsx etc.) |
| mock-api.ts | `src/renderer/lib/mock-api.ts` | DEPRECATED - remove all references |

## Low Priority

| Item | Location | Target |
|------|----------|--------|
| chats.ts | `src/main/lib/trpc/routers/chats.ts` | 2058 lines → consider extraction |
| worktree.ts | `src/main/lib/git/worktree.ts` | 1200 lines → consider extraction |

## Golden Principles (Enforce via gc-scan)

1. Prefer shared packages over hand-rolled helpers
2. Parse at boundary—never probe data YOLO-style; validate or use typed SDKs
3. File size: warn at 500L, fail at 1000L for new files
4. Structured logging: new code uses `[TAG]` prefix
