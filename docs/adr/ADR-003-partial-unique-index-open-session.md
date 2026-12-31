# ADR-003: Enforce one open session with a partial unique index

- Status: Accepted
- Date: 2026-12-31

## Context

CLAUDE.md requires multiple sessions per day but **only one active session per employee**, and tests for concurrent check-ins. A "find open session, then insert if none" approach has a race window: two requests can both see none and both insert.

## Decision

- `attendance_sessions` has a unique index on `{ employeeId: 1 }` with `partialFilterExpression: { status: "OPEN" }`, named `uniq_open_session_per_employee`.
- **Check-in** is a plain insert. A duplicate-key error (E11000) on that index becomes `409 ALREADY_CHECKED_IN`.
- **Check-out** is one `findOneAndUpdate({ employeeId, status: "OPEN" }, pipelineUpdate)` that sets `status`, `checkOutAt` and `durationSeconds` atomically. No match means `409 NO_OPEN_SESSION`.
- Status uses an explicit `"OPEN" | "CLOSED"` enum rather than `checkOutAt: null`, because partial index filters support equality but not `$eq: null`.

## Consequences

- Correct under any concurrency, with no transactions, locks or retries.
- The rule holds even for writes that bypass the service (scripts, a future admin tool).
- Tests must wait for index creation (`Model.init()`), or concurrency tests become flaky.
- Error mapping depends on the index name, so the name is part of the code contract.

## Alternatives considered

- **Check-then-insert inside a transaction**: MongoDB snapshot isolation doesn't stop two transactions from both inserting, unless they also write a common document. More complex for no gain.
- **`currentSessionId` field on the user, updated with a conditional update**: works, but adds dual-write consistency issues between two collections.
- **Application-level mutex**: breaks with more than one process.
