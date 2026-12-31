# ADR-005: Layered modules without a generic repository layer

- Status: Accepted
- Date: 2026-12-31

## Context

CLAUDE.md asks for separate controllers, services, repositories/models, middleware and validation schemas, and also says to avoid unnecessary abstractions.

## Decision

- Organise the code **by feature module** (`auth`, `users`, `attendance`, `reports`). Each module has `routes`, `controller`, `service`, `schemas`, `model` and `mapper` files.
- Services use **Mongoose models directly**. There is no `BaseRepository<T>` and no repository interfaces.
- Long or reused queries (the report aggregation, atomic check-out) are named functions in the module, for example `attendance.queries.ts` if `attendance.service.ts` grows past ~250 lines.
- No DI container. Modules import their dependencies directly, and tests use a real in-memory database instead of mocks.

## Consequences

- Fewer files and less indirection, so the code is easier to review in an assignment.
- Services are tested through the database, not with mocked repositories. Tests are slightly slower but more faithful.
- Swapping MongoDB for another database would touch services. That isn't a realistic requirement.

## Alternatives considered

- **Full repository pattern**: gives value with multiple data sources or heavy unit-test mocking. Neither applies here.
- **Layer-first folders (`controllers/`, `services/`, …)**: scatters each feature across the tree.
