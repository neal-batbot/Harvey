# Core Beliefs: Agent-First Operating Principles

Principles that guide Harvey development. Encode these as linter rules and structural tests; documentation alone does not keep coherence.

## 1. Parse at Boundary, Not Validate

All external data (HTTP body, IPC payload, env vars, user input) MUST be parsed with a schema at the boundary. Do not "validate" after the fact—parse into typed structures before use.

- tRPC: `.input(z.object(...))` required on all procedures
- HTTP handlers: `readJsonBody()` + Zod parse before business logic
- No `as any` or untyped `req.body` at boundaries

**Reference**: [Parse, Don't Validate](https://lexi-lambda.github.io/blog/2019/11/05/parse-don-t-validate/)

## 2. Shared Utility Packages Over Hand-Rolled Helpers

Prefer shared packages (`packages/*`) for reusable logic. Keep invariants centralized so agents can reason about behavior in one place. Avoid scattering helpers across features.

## 3. Agent Legibility First

Code is optimized for agent comprehension. Anything not in the repository effectively does not exist. Decisions in Slack, Google Docs, or people's heads are illegible to agents—push context into the repo.

- Favor "boring" technologies (composable, stable APIs, well-represented in training data)
- When upstream is opaque, consider reimplementing a small subset in-repo for full control and testability

## 4. Repository Is the System of Record

The repository is the single source of truth. Design docs, exec plans, product specs, and technical debt live in `docs/`. Version them with code. No external-only decisions.

## 5. Constraints Are Multipliers

Enforce invariants mechanically via linters and structural tests. Do not rely on code review alone. Once encoded, rules apply everywhere. Error messages must include remediation instructions for agent context.

## 6. Enforce Boundaries Centrally, Allow Autonomy Locally

Care deeply about boundaries, correctness, and reproducibility. Within those boundaries, allow significant freedom in how solutions are expressed. The output need not match human stylistic preferences—it must be correct, maintainable, and legible to future agent runs.
