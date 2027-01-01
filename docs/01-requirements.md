# 01 — Requirements

> **Status:** v1.1. All P0 requirements are implemented (tasks T02–T21). P1 requirements FR-AUTH-04, FR-EMP-07/08, FR-ATT-07, FR-REP-02 and FR-UI-06/07 are implemented (T22–T25), as is P2 FR-REP-03 (CSV export, T26). Demo data (T27), a browser smoke test (T28) and a deployment guide (T29) have been added. Items not built yet are listed in the README under "Known limitations".
> **Source note:** The original LessTaxi assignment brief is **not in this repository**. These requirements come from the engineering constraints in `CLAUDE.md` and the stated project goal (an HR and Attendance Management System). Anything that does not come directly from `CLAUDE.md` is marked as an **assumption** (§7). Check every assumption against the brief before implementation starts.

## 1. Purpose

LessTaxi needs a small internal system that lets:

- **employees** record when they start and stop work (check in / check out) and see their own attendance history, and
- **administrators** manage employee records and review attendance reports.

## 2. Scope

### In scope (MVP)

| Area | Summary |
|---|---|
| Authentication | Email + password login, JWT-based sessions, change own password |
| Employee management | Admin creates, views, updates, deactivates and reactivates employees |
| Attendance | Check in / check out, multiple sessions per day, one open session at a time |
| Attendance history | Employees see their own history; admins see everyone's |
| Reports | Admin daily/period summary per employee; "currently checked in" overview |

### Out of scope (explicitly)

Leave management, payroll, shift/roster scheduling, late/absent rules, geofencing or IP-restricted check-in, biometric devices, email notifications, password reset by email, multi-tenant support, audit-log UI, mobile native apps.

## 3. User roles

| Role | Description |
|---|---|
| `EMPLOYEE` | A staff member who records their own attendance. |
| `ADMIN` | An HR/operations user who manages employees and views reports. Admins are employees too (they have an employee code) and can record their own attendance. |
| Anonymous | Unauthenticated visitor. Can only reach the login page and `POST /auth/login`. |

### 3.1 Permission matrix

| Capability | Anonymous | EMPLOYEE | ADMIN |
|---|:-:|:-:|:-:|
| Log in | ✅ | ✅ | ✅ |
| View own profile | ❌ | ✅ | ✅ |
| Change own password | ❌ | ✅ | ✅ |
| Check in / check out (self) | ❌ | ✅ | ✅ |
| View own attendance history & current status | ❌ | ✅ | ✅ |
| View **another** user's attendance | ❌ | ❌ | ✅ |
| List / view employees | ❌ | ❌ | ✅ |
| Create / update employees | ❌ | ❌ | ✅ |
| Deactivate / reactivate employees | ❌ | ❌ | ✅ (not self) |
| Reset another user's password | ❌ | ❌ | ✅ |
| Force-close another user's open session | ❌ | ❌ | ✅ |
| View reports | ❌ | ❌ | ✅ |

All of these checks are enforced **on the backend**. The frontend only hides navigation for convenience.

## 4. Functional requirements

Priority: **P0** = must have for submission, **P1** = should have, **P2** = nice to have if time allows.

### 4.1 Authentication (AUTH)

| ID | Requirement | Priority |
|---|---|:-:|
| FR-AUTH-01 | A user logs in with email and password and receives an access token. | P0 |
| FR-AUTH-02 | Inactive users cannot log in. Their existing tokens stop working immediately. | P0 |
| FR-AUTH-03 | An authenticated user can fetch their own profile (`/auth/me`). | P0 |
| FR-AUTH-04 | An authenticated user can change their own password by supplying the current one. Doing so invalidates their other tokens. | P1 |
| FR-AUTH-05 | Login is rate-limited against brute force. | P0 |
| FR-AUTH-06 | There is no public self-registration. The first admin is created by a seed script. | P0 |

### 4.2 Employee management (EMP), admin only

| ID | Requirement | Priority |
|---|---|:-:|
| FR-EMP-01 | Create an employee with employee code, full name, email, initial password, role, and optional department, designation, phone and joining date. | P0 |
| FR-EMP-02 | Email and employee code are unique across all users, including inactive ones. | P0 |
| FR-EMP-03 | List employees with pagination, a text search (name / email / code) and filters (status, role, department). | P0 |
| FR-EMP-04 | View a single employee. | P0 |
| FR-EMP-05 | Update an employee's profile fields and role. The employee code cannot be changed. | P0 |
| FR-EMP-06 | Deactivate an employee (soft). History is kept. An open session is closed automatically. | P0 |
| FR-EMP-07 | Reactivate a deactivated employee. | P1 |
| FR-EMP-08 | Reset an employee's password (admin sets a new temporary password). | P1 |
| FR-EMP-09 | An admin cannot deactivate themselves or demote themselves, and the system always keeps at least one active admin. | P0 |

### 4.3 Attendance (ATT)

| ID | Requirement | Priority |
|---|---|:-:|
| FR-ATT-01 | An active user can check in. The server records the timestamp. | P0 |
| FR-ATT-02 | An active user with an open session can check out. The server records the timestamp and duration. | P0 |
| FR-ATT-03 | A user may have multiple sessions per day, but never more than one open session at a time. | P0 |
| FR-ATT-04 | A user can see their current status (checked in since X / checked out). | P0 |
| FR-ATT-05 | A user can list their own sessions filtered by date range, with pagination. | P0 |
| FR-ATT-06 | An admin can list all sessions filtered by employee, date range and status. | P0 |
| FR-ATT-07 | An admin can force-close another user's open session (for a forgotten check-out). The close time is the server time and the session is flagged as admin-closed. | P1 |

### 4.4 Reports (REP), admin only

| ID | Requirement | Priority |
|---|---|:-:|
| FR-REP-01 | Attendance summary for a date range: total worked time, session count, first check-in and last check-out per employee per day. | P0 |
| FR-REP-02 | "Today" overview: employees currently checked in, number who attended today, total active employees. | P1 |
| FR-REP-03 | CSV export of the summary report. | P2 |

### 4.5 Frontend (UI)

| ID | Requirement | Priority |
|---|---|:-:|
| FR-UI-01 | Login page. | P0 |
| FR-UI-02 | Employee dashboard: current status, a check-in/check-out button, today's sessions and total. | P0 |
| FR-UI-03 | Employee attendance history page with a date filter. | P0 |
| FR-UI-04 | Admin employee list, create and edit pages, with a deactivate action. The reactivate action (FR-EMP-07) was added in T24. | P0 |
| FR-UI-05 | Admin attendance list and summary report pages. | P0 |
| FR-UI-06 | Responsive layout so employees can check in from a phone. | P1 |
| FR-UI-07 | Change-password page. | P1 |

## 5. Non-functional requirements

| ID | Category | Requirement |
|---|---|---|
| NFR-01 | Security | bcrypt password hashing (cost ≥ 10). Password hashes never leave the data layer. Secrets live only in environment variables. RBAC and ownership are enforced server-side. See `05-security-design.md`. |
| NFR-02 | Integrity | Attendance timestamps are generated by the server only. The "one open session" rule is guaranteed by a DB constraint, not by application checks alone. |
| NFR-03 | Validation | Every request body, query and path parameter is validated with Zod. Unknown fields are rejected. |
| NFR-04 | Maintainability | TypeScript `strict`. Modular layout (routes → controllers → services → models). Centralized error handling. Consistent naming. |
| NFR-05 | API | REST, JSON, versioned under `/api/v1`, consistent response envelope and error codes. No silent contract changes. |
| NFR-06 | Testability | Unit and integration tests run locally with no external services (in-memory MongoDB). |
| NFR-07 | Performance | Designed for up to ~500 employees and ~100k sessions/year. p95 API latency under 300 ms at that scale. All list endpoints paginated and indexed. |
| NFR-08 | Usability | Check-in/out reachable in one tap from the dashboard. Clear error messages. Works on mobile viewports. |
| NFR-09 | Observability | Structured request logs (method, path, status, duration, request id) with no passwords or tokens. `/health` endpoint. |
| NFR-10 | Portability | Runs locally with Node 22 LTS and MongoDB Atlas (or local MongoDB). Configured entirely through env vars. |

## 6. Business rules and edge cases

### 6.1 Business rules

| ID | Rule |
|---|---|
| BR-01 | Every user (admin or employee) is one `users` document with a unique `email` and a unique `employeeCode`. |
| BR-02 | Emails are stored trimmed and lower-cased. Employee codes are stored trimmed and upper-cased. Uniqueness is checked on the normalized value. |
| BR-03 | The employee code is immutable after creation, so historical reports stay stable. |
| BR-04 | A user's status is `ACTIVE` or `INACTIVE`. Only `ACTIVE` users can authenticate or record attendance. |
| BR-05 | Users are never hard-deleted. Deactivation keeps the user and all attendance history. |
| BR-06 | A user can have at most one session with status `OPEN`. This is enforced by a partial unique index. |
| BR-07 | `checkInAt` and `checkOutAt` are always the server's clock (UTC). The API does not accept client-supplied timestamps. |
| BR-08 | A session belongs to the **work date** of its check-in, computed in the configured company timezone (`APP_TIMEZONE`). A session that crosses midnight counts entirely toward the check-in date. |
| BR-09 | `durationSeconds = checkOutAt − checkInAt`. It is computed by the server at close time and stored. |
| BR-10 | Closing a session records a `closeReason`: `EMPLOYEE` (normal check-out), `ADMIN` (force-close) or `DEACTIVATION` (auto-close). |
| BR-11 | Breaks are not a separate concept. A break is the gap between two sessions on the same day. |
| BR-12 | There must always be at least one `ACTIVE` `ADMIN`. An admin cannot deactivate or demote themselves. |
| BR-13 | Changing a password (self or admin reset) increments `tokenVersion`, which invalidates outstanding tokens. Deactivation does the same. |
| BR-14 | Open sessions older than `MAX_SESSION_HOURS` (default 16) are flagged as `exceedsMaxDuration` in reports. They are **not** auto-closed in the MVP (A-07). |

### 6.2 Edge cases and expected behaviour

| ID | Scenario | Expected behaviour |
|---|---|---|
| EC-01 | Check-in while already checked in | `409 ALREADY_CHECKED_IN`. The existing open session is returned in `details`. |
| EC-02 | Check-out with no open session | `409 NO_OPEN_SESSION` |
| EC-03 | Double-click / concurrent check-in requests | Exactly one succeeds (`201`). The others get `409 ALREADY_CHECKED_IN` because the partial unique index rejects them (E11000). |
| EC-04 | Concurrent check-out requests | The atomic `findOneAndUpdate` closes the session once. The second request gets `409 NO_OPEN_SESSION`. |
| EC-05 | Client sends `checkInAt` / `timestamp` in the body | `400 VALIDATION_ERROR` (strict schema, no extra keys). |
| EC-06 | Session spans midnight | Counted entirely on the check-in work date (BR-08). |
| EC-07 | Very short session (seconds) | Allowed and recorded. No minimum duration. |
| EC-08 | Forgotten check-out (session open for days) | Stays open. Reports flag it. An admin can force-close it (FR-ATT-07). The user can still check out normally. |
| EC-09 | Employee is deactivated while checked in | The deactivation service closes the session with `closeReason: DEACTIVATION` in the same operation, and the user's tokens are invalidated. |
| EC-10 | A deactivated user's token is still unexpired | `401 UNAUTHENTICATED`, because the per-request user lookup sees `INACTIVE` / a mismatched `tokenVersion`. |
| EC-11 | Role changed while a token is live | Takes effect on the next request, because the role is read from the DB, not trusted from the token. |
| EC-12 | Employee tries to read another employee's attendance | There is no endpoint that accepts another user's ID for employees. Admin-only routes return `403 FORBIDDEN`. |
| EC-13 | Duplicate email / employee code on create or update (including races) | `409 DUPLICATE_EMAIL` / `409 DUPLICATE_EMPLOYEE_CODE`, mapped from the unique index error. |
| EC-14 | Email differs only by case or whitespace | Treated as a duplicate (BR-02). |
| EC-15 | Admin tries to deactivate or demote themselves, or the last admin | `409 LAST_ADMIN` / `409 CANNOT_MODIFY_SELF` |
| EC-16 | Password longer than 72 bytes | `400 VALIDATION_ERROR`. bcrypt silently truncates past 72 bytes, so long passwords are rejected rather than truncated. |
| EC-17 | Date range with `from > to`, or a range over 366 days | `400 VALIDATION_ERROR` |
| EC-18 | Invalid ObjectId in a path | `400 VALIDATION_ERROR` (not a 500 CastError). |
| EC-19 | Reactivating a user | Allowed. They start with no open session. History is unchanged. |
| EC-20 | Server clock / timezone change (DST) | Timestamps are stored in UTC. Only `workDate` derivation uses the timezone, through `Intl`, which handles DST. |

## 7. Ambiguities and assumptions

These are the points where the brief (not available) or common sense leaves a real choice. Each has a working assumption so design can continue.

| ID | Question | Working assumption | Impact if wrong |
|---|---|---|---|
| A-00 | What exactly does the LessTaxi brief require? | The scope in §2. | **High.** Re-check §4 against the brief before coding starts (task T01). |
| A-01 | Can employees self-register? | No. Admins create accounts, and a seed script creates the first admin. | Low. A register endpoint could be added. |
| A-02 | Do admins record attendance? | Yes. Every user is an employee with an employee code. | Low |
| A-03 | Who assigns employee codes? | The admin enters them. Format `^[A-Z0-9-]{3,20}$`. | Low. Could be auto-generated instead. |
| A-04 | Which timezone defines a "day"? | **Confirmed:** a single company timezone, `Asia/Kolkata`, configured through `APP_TIMEZONE` (default `Asia/Kolkata`). | Medium. Per-employee timezones would need a schema field. |
| A-05 | Are breaks tracked explicitly? | No. Multiple sessions per day cover breaks (BR-11). | Medium |
| A-06 | Can admins create or edit attendance manually (corrections)? | **Confirmed:** no arbitrary timestamp edits, because that conflicts with "server-generated timestamps". Only force-close at server time. | Medium. If corrections are required, add a separate audited "adjustment" record. |
| A-07 | Should forgotten sessions auto-close? | No. They are flagged in reports and an admin can force-close them. | Low. A scheduled job could be added later. |
| A-08 | Are late arrivals, absences or overtime needed? | No. That needs shift definitions, which are out of scope. Reports show worked time only. | Medium |
| A-09 | Report export format? | JSON API plus an on-screen table. CSV is P2. | Low |
| A-10 | How is a password recovered? | An admin resets it (FR-EMP-08). No email infrastructure. | Low |
| A-11 | Is department a managed list? | Free-text string, filterable by exact match. | Low |
| A-12 | Is a deployment required? | **Confirmed:** local first. Optional deployment to Vercel + Render + Atlas is documented step by step in `08-deployment.md` (T29). | Medium. Affects the cookie vs bearer decision (ADR-004). |
| A-13 | Is a forced password change required at first login? | Not in the MVP (P2 `mustChangePassword` flag). | Low |

## 8. Glossary

| Term | Meaning |
|---|---|
| Session | One check-in → check-out interval (`attendance_sessions` document). |
| Open session | A session with `status: OPEN` (checked in, not yet checked out). |
| Work date | The calendar date (`YYYY-MM-DD`) of the check-in in `APP_TIMEZONE`. |
| Active user | A user with `status: ACTIVE`. |
