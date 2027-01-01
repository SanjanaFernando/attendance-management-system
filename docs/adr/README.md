# Architecture Decision Records

Short records of significant decisions. Format: Context → Decision → Consequences → Alternatives considered.
A record is never edited once it is **Accepted**. To change a decision, add a new ADR that supersedes the old one.

| ADR | Title | Status |
|---|---|---|
| [ADR-001](ADR-001-monorepo-two-apps.md) | Monorepo with two independent apps | Accepted |
| [ADR-002](ADR-002-single-users-collection.md) | Single `users` collection for identity and employee profile | Accepted |
| [ADR-003](ADR-003-partial-unique-index-open-session.md) | Enforce one open session with a partial unique index | Accepted |
| [ADR-004](ADR-004-jwt-bearer-with-token-version.md) | Stateless JWT bearer tokens with `tokenVersion` revocation | Accepted |
| [ADR-005](ADR-005-layering-without-generic-repositories.md) | Layered modules without a generic repository layer | Accepted |
| [ADR-006](ADR-006-work-date-and-timezone.md) | Company timezone and stored `workDate` | Accepted |
| [ADR-007](ADR-007-soft-deactivation.md) | Soft deactivation, no hard deletes | Accepted |
| [ADR-008](ADR-008-testing-stack.md) | Vitest + Supertest + mongodb-memory-server | Accepted |
| [ADR-009](ADR-009-ui-component-system.md) | shadcn/ui on Radix, design tokens and CSS-only motion | Accepted |

Template:

```md
# ADR-NNN: Title
- Status: Proposed | Accepted | Superseded by ADR-XXX
- Date: YYYY-MM-DD
## Context
## Decision
## Consequences
## Alternatives considered
```
