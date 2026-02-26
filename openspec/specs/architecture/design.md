# Architecture Design

Technical decisions for layered domain model and Providers.

## Context

Harvey is an Electron app with main/renderer separation. Agent-generated code benefits from strict boundaries; without mechanical enforcement, drift is inevitable.

## Goals

- Enforce dependency direction so agents cannot introduce circular or backward deps
- Single entry point for cross-cutting concerns (Providers)
- Parse-at-boundary so agents cannot "YOLO" external data

## Non-Goals

- Prescribe implementation libraries (Zod is common but not mandated)
- Migrate all existing code immediately (grandfather current violations, fail on new)

## Layer Mapping

| Layer | Harvey Location | Allowed Deps |
|-------|-----------------|--------------|
| Types | `src/shared/`, `packages/protocol/` | None (or stdlib only) |
| Config | `src/main/lib/config.ts` | Types |
| Repo | `src/main/lib/db/` | Types, Config |
| Service | `src/main/lib/*/` (non-trpc) | Types, Config, Repo |
| Runtime | `src/main/lib/trpc/`, `src/main/index.ts` | Types, Config, Service |
| UI | `src/renderer/features/*/` | Types, Providers |
| Providers | `src/renderer/contexts/`, `lib/trpc.ts` | Types, external APIs |

## Provider Contracts

- **tRPC**: `createRuntimeLinks()` chooses IPC or HTTP; UI never imports main directly for data
- **Auth**: `getDesktopApi()`, IPC bridge for `auth-manager`
- **Platform**: `isDesktopApp()`, `getPlatform()` from `lib/utils/platform.ts`

## Migration Plan

1. Linters fail on **new** violations; existing violations tracked in tech-debt-tracker
2. Refactor oversized files and cross-boundary imports incrementally
3. Promote rules into code; when docs fall short, encode in tooling
