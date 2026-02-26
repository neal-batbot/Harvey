# Projects Domain

Local folders, worktrees, git operations.

## Boundaries

| Layer | Location | Purpose |
|-------|----------|---------|
| Types | Drizzle schema, `src/shared/` | Project, Chat, worktree types |
| Repo | `src/main/lib/db/` (projects table) | DB access |
| Service | `src/main/lib/trpc/routers/projects.ts` | Project logic |
| Runtime | `trpc/routers/projects.ts` | tRPC procedures |
| UI | `src/renderer/features/sidebar/`, ProjectSelector | Folder picker, list |

## Key Files

- `src/main/lib/db/schema/index.ts` — projects, chats, sub_chats
- `src/main/lib/trpc/routers/projects.ts`
- `src/main/lib/git/worktree.ts`, `git-operations.ts`
- `src/renderer/features/sidebar/agents-sidebar.tsx`

## Allowed Edges

- UI → tRPC (projects.list, projects.create, etc.)
- Runtime → db, git lib
- No renderer → main (except type-only)
