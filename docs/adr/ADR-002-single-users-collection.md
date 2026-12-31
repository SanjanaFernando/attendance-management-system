# ADR-002: Single `users` collection for identity and employee profile

- Status: Accepted
- Date: 2026-12-31

## Context

The system has login identities (email, password, role) and employee records (employee code, department, …). Every person who logs in is an employee, admins included (assumption A-02), and every employee logs in.

## Decision

Store both in one `users` collection. `employeeCode` and `email` are required on every document and each has a unique index. `role` distinguishes ADMIN from EMPLOYEE. The API exposes the resource as `/employees`.

## Consequences

- One lookup at login and in `authenticate`. There's no join to keep in sync and no orphaned records.
- Uniqueness of email and code is a plain unique index, not a partial one.
- `passwordHash` lives next to profile data, so leak prevention depends on `select: false` and DTO mappers (see the security design, T3). This is tested explicitly.
- If the business later needs employees who **don't** log in (e.g. drivers tracked by someone else), a split into `employees` + `accounts` would be required.

## Alternatives considered

- **`accounts` + `employees` collections (1:1)**: cleaner separation of credentials, but it doubles the writes on create, needs a transaction for consistency, and adds a lookup on every request. Not justified at this scope.
