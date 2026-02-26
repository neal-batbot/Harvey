# Quality Score

Per-domain quality grades. Updated periodically; agents and humans use this to prioritize work.

| Domain | Types | Boundary | Tests | File Size | Logging | Overall |
|--------|-------|----------|-------|-----------|---------|---------|
| Chat | C | D | F | F (7475L max) | D | D |
| Projects | B | C | D | B | D | C |
| Auth | B | C | D | B | D | C |
| Claude | C | C | D | F (3026L max) | D | D |
| Enterprise | C | B | D | D (1491L) | D | C |

## Legend

- **Types**: Schema coverage, Zod at boundaries, shared contracts
- **Boundary**: Parse-at-boundary adherence, no `as any` at edges
- **Tests**: Unit + integration coverage, structural tests
- **File Size**: Largest file in domain (F = >1000L, D = 500–1000L, C = 300–500, B = 100–300, A = <100)
- **Logging**: Structured logging usage (D = mostly console.log)

## Last Updated

Baseline: Initial harness architecture setup. Update within 30 commits of significant changes.
