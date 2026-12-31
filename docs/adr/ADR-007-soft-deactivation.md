# ADR-007: Soft deactivation, no hard deletes

- Status: Accepted
- Date: 2026-12-31

## Context

CLAUDE.md requires attendance history to be kept after deactivation. Deleting a user would orphan their sessions or force them to be deleted too.

## Decision

- Users have `status: ACTIVE | INACTIVE`. There is no delete endpoint or service function.
- Deactivation: set `INACTIVE`, set `deactivatedAt`/`deactivatedBy`, increment `tokenVersion`, and close any open session with `closeReason: DEACTIVATION`. These steps run in a transaction where available (see the database design §6.3).
- Inactive users can't log in, and their existing tokens are rejected. Their email and employee code **stay reserved**.
- Reactivation is allowed and keeps history.

**Amendment (2026-12-31, during T10):** the deactivation steps run **sequentially without a transaction**: set `INACTIVE` first, then close open sessions. Combined with the check-in race guard, that order covers every interleaving with a concurrent check-in. A transaction would leave a gap (see `docs/03-database-design.md` §6.3).

## Consequences

- Reports for past periods stay complete and keep showing former employees, marked `INACTIVE`.
- An inactive person's email can't be reused for a new account. The correct path is reactivation, which is documented.
- Real erasure requests (GDPR-style) would need a separate anonymisation procedure. That's out of scope.

## Alternatives considered

- **Hard delete with cascade**: violates the history requirement.
- **Archive collection**: more moving parts for no benefit at this scale.
