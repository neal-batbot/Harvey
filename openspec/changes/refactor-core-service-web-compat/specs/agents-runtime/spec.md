## ADDED Requirements
### Requirement: Runtime Transport Negotiation
The renderer SHALL select transport at runtime so desktop can use IPC while web uses HTTP tRPC without rewriting business logic.

#### Scenario: Desktop default transport
- **WHEN** renderer runs in desktop host and `VITE_USE_CORE_SERVICE` is not `"true"`
- **THEN** tRPC client uses IPC transport

#### Scenario: Web/core-service transport
- **WHEN** renderer runs outside desktop host OR `VITE_USE_CORE_SERVICE` is `"true"`
- **THEN** tRPC client uses HTTP batch transport to `/api/trpc` with cookie credentials

### Requirement: Host Capability Contract
The system SHALL expose host capability levels and return explicit unsupported-capability errors for unavailable host operations.

#### Scenario: Web-only unsupported file read
- **WHEN** web host adapter receives `readFile` request
- **THEN** it returns `UNSUPPORTED_CAPABILITY` for `fileRead`

### Requirement: Unified Stream Event Shape
The system SHALL normalize IPC and SSE chat stream payloads into `status`, `content`, `done`, and `error` events.

#### Scenario: Claude finish event normalization
- **WHEN** a Claude chunk with `type = "finish"` is received
- **THEN** stream mapper emits a `done` event

#### Scenario: SSE done marker normalization
- **WHEN** an SSE payload `[DONE]` is received
- **THEN** stream mapper emits a `done` event
