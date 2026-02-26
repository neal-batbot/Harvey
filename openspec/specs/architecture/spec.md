# Architecture Spec

Enforced via `lint:arch`, `lint:boundaries`, and `tests/architecture/`.

## Requirement: Forward-Only Dependency Direction

Within each business domain, code SHALL depend only "forward" through the layer stack: Types → Config → Repo → Service → Runtime → UI.

### Scenario: Types has no internal deps

- **WHEN** a file in `src/shared/` or `packages/protocol/` is analyzed
- **THEN** it has no imports from other Harvey layers (Config, Repo, Service, Runtime, UI)

### Scenario: UI does not import from main

- **WHEN** a file in `src/renderer/**` imports from `src/main/**`
- **THEN** the import is disallowed (exception: `import type { AppRouter }` for tRPC client typing)

### Scenario: Repo does not import from harvey or trpc

- **WHEN** a file in `src/main/lib/db/**` imports from `src/main/lib/harvey/**` or `src/main/lib/trpc/**`
- **THEN** the import is disallowed

### Scenario: Packages are self-contained

- **WHEN** a file in `packages/**` imports from `src/**`
- **THEN** the import is disallowed

## Requirement: Providers as Single Cross-Cutting Entry

Cross-cutting concerns (auth, tRPC, platform, feature flags) SHALL enter the application through explicit Provider interfaces. UI SHALL access backend only via tRPC or other Provider-injected services.

### Scenario: UI accesses backend via tRPC only

- **WHEN** renderer needs data from main process
- **THEN** it uses tRPC client (from TRPCProvider), not direct IPC or main imports

### Scenario: Auth injected via Provider

- **WHEN** UI needs auth state or user info
- **THEN** it uses `getDesktopApi()` or auth context from Providers, not direct auth-manager import

## Requirement: Boundary Parsing

All external data (HTTP body, IPC payload, env-derived config) SHALL be parsed with a schema at the boundary before use. Do not validate after-the-fact; parse into typed structures.

### Scenario: tRPC procedures have input schema

- **WHEN** a tRPC procedure is defined
- **THEN** it has `.input(z.object(...))` or `.input(undefined)` (explicit, not omitted)

### Scenario: HTTP handlers parse body

- **WHEN** an HTTP handler reads request body
- **THEN** it uses `readJsonBody()` or equivalent and parses/validates before business logic

### Scenario: No any at boundaries

- **WHEN** code is at a domain boundary (tRPC input/output, HTTP handler)
- **THEN** it does not use `as any` or untyped access to external data
