# Security Invariants

Security constraints enforced in Harvey.

## Credentials

- **Auth tokens**: Encrypted with Electron `safeStorage` before persistence
- **API keys**: Never logged; use env vars, not hardcoded

## Boundaries

- **Parse at boundary**: All external input validated before use (tRPC Zod, HTTP body parse)
- **Path traversal**: `resolveSafePath()` enforces project-root containment for file ops

## External Dependencies

- **CSP**: Content Security Policy restricts script sources
- **OAuth**: Deep link callback validated; state used to prevent CSRF
