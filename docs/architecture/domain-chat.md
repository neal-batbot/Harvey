# Chat Domain

Messages, streaming, sub-chats, slash commands.

## Boundaries

| Layer | Location | Purpose |
|-------|----------|---------|
| Types | `src/shared/`, tRPC input schemas | Message shapes, sub-chat mode |
| Repo | `src/main/lib/db/` (chats, sub_chats tables) | CRUD for chats |
| Service | `src/main/lib/trpc/routers/chats.ts`, `claude.ts` | Session orchestration |
| Runtime | `trpc/routers/chats.ts`, `claude.ts` | tRPC procedures |
| UI | `src/renderer/features/agents/` | active-chat, messages, input, sidebar |

## Key Files

- `src/renderer/features/agents/main/active-chat.tsx` — main chat (7475L, tech debt)
- `src/renderer/features/agents/main/chat-input-area.tsx`
- `src/renderer/features/agents/main/messages-list.tsx`
- `src/main/lib/trpc/routers/chats.ts`
- `src/main/lib/trpc/routers/claude.ts`

## Allowed Edges

- UI → tRPC (chats.list, claude.send, etc.)
- Runtime → db, Claude SDK
- No renderer → main direct imports (except `import type { AppRouter }`)
