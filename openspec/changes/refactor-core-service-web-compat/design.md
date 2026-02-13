## Context
The desktop app currently uses `trpc-electron` IPC directly in renderer clients/providers. This hard binding prevents same UI/runtime from connecting to a web-hosted endpoint. Existing Harvey API endpoints expose OpenAI-compatible HTTP but not a contract-aligned tRPC surface for renderer runtime fallback.

## Goals / Non-Goals
- Goals:
  - Introduce core service contracts and adapters so chat lifecycle can be reused by desktop and web.
  - Keep desktop default behavior unchanged unless `USE_CORE_SERVICE=true`/`VITE_USE_CORE_SERVICE=true`.
  - Normalize stream semantics (`status/content/done/error`) across IPC and SSE.
- Non-Goals:
  - Full parity for desktop-native OS capabilities in web.
  - Immediate migration of all desktop-only routers to web-safe variants.

## Decisions
- Decision: Keep existing desktop IPC route as default; add runtime transport switch.
- Decision: Gate new `/api/trpc` with `USE_CORE_SERVICE=true` for controlled rollout.
- Decision: Use cookie-based web fetch (`credentials: include`) for same-origin web mode.
- Decision: Add capability guard utility in renderer for desktop-only behaviors.

## Risks / Trade-offs
- Risk: Renderer type still references full desktop `AppRouter`; web fallback may call procedures not yet implemented in core router.
  - Mitigation: Keep feature flag off by default and enable for core-chat web flows first.
- Risk: Cookie/session validation is minimal in this phase.
  - Mitigation: middleware guard in core router plus follow-up hardening.

## Migration Plan
1. Deploy with defaults (`USE_CORE_SERVICE=false`, `VITE_USE_CORE_SERVICE` unset).
2. Validate desktop regression baseline.
3. Enable `USE_CORE_SERVICE=true` in API-only runtime and run web smoke tests.
4. Enable `VITE_USE_CORE_SERVICE=true` for targeted web build/environment.
5. Expand core router coverage and then retire IPC-only assumptions in renderer.

## Open Questions
- Should web runtime use a dedicated `CoreRouter` client type instead of desktop `AppRouter` in phase 2?
- Should cookie enforcement be mandatory in all environments or only production?
