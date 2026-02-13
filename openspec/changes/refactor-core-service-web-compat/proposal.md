# Change: Refactor runtime for web-compatible core service

## Why
Harvey renderer currently depends on Electron IPC links for tRPC, and backend orchestration is tightly coupled to desktop router/runtime details. This blocks running the same core chat lifecycle from web without re-implementing business logic.

## What Changes
- Add a platform-neutral core service package for chat session orchestration and history access.
- Add protocol package for stream event and host capability contracts.
- Add host adapter package with desktop/web adapters and unsupported-capability semantics.
- Add transport helpers to normalize stream events between IPC and SSE.
- Add runtime tRPC link factory in renderer (desktop IPC vs web HTTP batch link with cookies).
- Add core-service-gated `/api/trpc` endpoint in Harvey API server (`USE_CORE_SERVICE=true`).
- Add capability guard helpers in renderer for desktop-only controls.

## Impact
- Affected specs: `agents-runtime`
- Affected code:
  - `/Users/neal/Downloads/AI-agent-project/Harvey/src/renderer/lib/trpc.ts`
  - `/Users/neal/Downloads/AI-agent-project/Harvey/src/renderer/contexts/TRPCProvider.tsx`
  - `/Users/neal/Downloads/AI-agent-project/Harvey/src/main/lib/harvey/openai-api.ts`
  - `/Users/neal/Downloads/AI-agent-project/Harvey/packages/core-service/src/index.ts`
  - `/Users/neal/Downloads/AI-agent-project/Harvey/packages/core-service/src/router.ts`
