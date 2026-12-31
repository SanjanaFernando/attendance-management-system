# 04 — API Specification

> **Status:** v1.0. P0 endpoints are implemented. P1 endpoints are specified but not built yet (marked in §1). This document is the contract between `frontend/` and `backend/`. Any change to it must be explicit (CLAUDE.md: "Do not silently change established API contracts").

## 1. Endpoint summary

Base URL: `/api/v1`

| # | Method | Path | Auth | Role | Purpose | Priority |
|---|---|---|:-:|---|---|:-:|
| 1 | GET | `/health` | – | – | Liveness + DB status | P0 |
| 2 | POST | `/auth/login` | – | – | Log in, get token (rate-limited) | P0 |
| 3 | GET | `/auth/me` | ✅ | any | Current user profile | P0 |
| 4 | PATCH | `/auth/me/password` | ✅ | any | Change own password (rate-limited) | P1 · not built (T22) |
| 5 | GET | `/employees` | ✅ | ADMIN | List/search employees | P0 |
| 6 | POST | `/employees` | ✅ | ADMIN | Create employee | P0 |
| 7 | GET | `/employees/:id` | ✅ | ADMIN | Employee detail | P0 |
| 8 | PATCH | `/employees/:id` | ✅ | ADMIN | Update profile / role | P0 |
| 9 | POST | `/employees/:id/deactivate` | ✅ | ADMIN | Soft-deactivate | P0 |
| 10 | POST | `/employees/:id/reactivate` | ✅ | ADMIN | Reactivate | P1 · not built (T22) |
| 11 | POST | `/employees/:id/reset-password` | ✅ | ADMIN | Set a temporary password | P1 · not built (T22) |
| 12 | POST | `/attendance/check-in` | ✅ | any | Start a session (self) | P0 |
| 13 | POST | `/attendance/check-out` | ✅ | any | Close own open session | P0 |
| 14 | GET | `/attendance/me/current` | ✅ | any | Own open session or null | P0 |
| 15 | GET | `/attendance/me` | ✅ | any | Own session history | P0 |
| 16 | GET | `/attendance` | ✅ | ADMIN | All sessions with filters | P0 |
| 17 | POST | `/attendance/:sessionId/force-close` | ✅ | ADMIN | Close someone's open session | P1 · not built (T23) |
| 18 | GET | `/reports/attendance-summary` | ✅ | ADMIN | Per employee per day totals | P0 |
| 19 | GET | `/reports/today` | ✅ | ADMIN | Live overview | P1 · not built (T23) |

All P0 endpoints (14 routes) are implemented and covered by the permission-matrix test (`backend/tests/integration/permissions.matrix.test.ts`). Until a P1 endpoint is built, calling it returns `404 NOT_FOUND`. Its contract below is the target for that task and will not change silently.

**Ownership by design:** the self-service endpoints (`/attendance/check-in`, `/check-out`, `/me*`, `/auth/me*`) take **no user ID from the client**. The user is always `req.auth.userId` from the verified token. Employees have no route that accepts another user's ID.

## 2. Conventions

### 2.1 Transport

- JSON only: `Content-Type: application/json`. Bodies are limited to 10 kB.
- Authentication: `Authorization: Bearer <accessToken>`.
- Timestamps in responses are ISO 8601 UTC strings (`2026-03-02T03:32:00.000Z`). Work dates are `YYYY-MM-DD` strings in the company timezone.
- IDs are 24-character hex ObjectId strings, exposed as `id` (never `_id`).
- All request schemas are **strict**: unknown keys produce `400 VALIDATION_ERROR`.

### 2.2 Success envelope

```json
{ "data": { } }
```

List endpoints:

```json
{
  "data": [ ],
  "meta": { "page": 1, "limit": 20, "total": 134, "totalPages": 7 }
}
```

Pagination query: `page` (int ≥ 1, default 1) and `limit` (int 1–100, default 20).

### 2.3 Error envelope

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Request validation failed",
    "details": [{ "path": "body.email", "message": "Invalid email" }],
    "requestId": "b6f0c1e2-…"
  }
}
```

`details` is optional and code-specific. `requestId` is also sent as the `X-Request-Id` response header.

### 2.4 Error codes

The implementation's source of truth is `ERROR_CATALOGUE` in `backend/src/lib/errors.ts`. Each code has exactly one HTTP status. Messages are generic and never echo stored data (e.g. a duplicate email is not repeated back).

| HTTP | Code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Zod failure (body/query/params), invalid ObjectId, bad date range |
| 400 | `INVALID_JSON` | Malformed JSON body |
| 400 | `BAD_REQUEST` | Any other unreadable request (unsupported body encoding, aborted upload) |
| 401 | `UNAUTHENTICATED` | Missing/invalid/expired token, user inactive, `tokenVersion` mismatch |
| 401 | `INVALID_CREDENTIALS` | Wrong email or password, **or** inactive account (deliberately the same message) |
| 401 | `INVALID_CURRENT_PASSWORD` | Change-password with a wrong current password |
| 403 | `FORBIDDEN` | Authenticated but the role is not allowed |
| 404 | `NOT_FOUND` | Resource or route not found. An unsupported method on a known path also returns 404 (no 405). |
| 409 | `CONFLICT` | Unique-index violation not covered by a more specific code (fallback) |
| 409 | `DUPLICATE_EMAIL` | Email already used |
| 409 | `DUPLICATE_EMPLOYEE_CODE` | Employee code already used |
| 409 | `ALREADY_CHECKED_IN` | Open session exists |
| 409 | `NO_OPEN_SESSION` | Check-out / force-close with no open session |
| 409 | `ALREADY_INACTIVE` / `ALREADY_ACTIVE` | Deactivate/reactivate no-op |
| 409 | `CANNOT_MODIFY_SELF` | Admin deactivating/demoting self |
| 409 | `LAST_ADMIN` | Would leave zero active admins |
| 413 | `PAYLOAD_TOO_LARGE` | Request body over 10 kB |
| 429 | `RATE_LIMITED` | Too many attempts. A `Retry-After` header is set. |
| 500 | `INTERNAL_ERROR` | Unexpected error (generic message) |

### 2.5 Shared DTOs

```ts
type Role = 'ADMIN' | 'EMPLOYEE';
type UserStatus = 'ACTIVE' | 'INACTIVE';

interface UserDTO {
  id: string;
  employeeCode: string;
  fullName: string;
  email: string;
  role: Role;
  status: UserStatus;
  department: string | null;
  designation: string | null;
  phone: string | null;
  joinedOn: string | null;      // YYYY-MM-DD
  lastLoginAt: string | null;
  deactivatedAt: string | null;
  createdAt: string;
  updatedAt: string;
}
// passwordHash and tokenVersion are NEVER included.

type SessionStatus = 'OPEN' | 'CLOSED';
type CloseReason = 'EMPLOYEE' | 'ADMIN' | 'DEACTIVATION';

interface AttendanceSessionDTO {
  id: string;
  employeeId: string;
  workDate: string;              // YYYY-MM-DD (APP_TIMEZONE)
  checkInAt: string;
  checkOutAt: string | null;
  status: SessionStatus;
  durationSeconds: number | null;
  closeReason: CloseReason | null;
}

interface EmployeeRefDTO { id: string; employeeCode: string; fullName: string; status: UserStatus; }

interface AdminAttendanceSessionDTO extends AttendanceSessionDTO {
  employee: EmployeeRefDTO;
}
```

## 3. Endpoints

### 3.1 `GET /health`

`200 { "data": { "status": "ok", "db": "up", "time": "2026-03-02T03:32:00.000Z" } }`. Returns `503 { "data": { "status": "degraded", "db": "down", "time": "…" } }` if the DB is not connected or the ping does not answer within 2 s.

---

### 3.2 `POST /auth/login`

Rate limit (checked before validation, so malformed requests count too):
- per IP + email: `LOGIN_RATE_LIMIT_MAX` **failed** attempts per `LOGIN_RATE_LIMIT_WINDOW_MIN` (default 5 / 15 min). Successful logins don't count. The email is compared case-insensitively. Once the limit is hit, even the correct password gets `429` until the window resets.
- per IP: 10 × `LOGIN_RATE_LIMIT_MAX` attempts of any outcome per window (default 50 / 15 min), against one address trying many emails.
- `429` responses carry `Retry-After` (seconds). All responses carry the standard `RateLimit` / `RateLimit-Policy` headers.

The login and `/auth/me` responses carry `Cache-Control: no-store`.

Request:

```json
{ "email": "asha.rao@lesstaxi.example", "password": "S3cure-pass!" }
```

| Field | Rules |
|---|---|
| `email` | string, trimmed, lower-cased, valid email, ≤ 254 |
| `password` | string, 1–72 bytes (login does not enforce the complexity policy) |

`200`:

```json
{
  "data": {
    "accessToken": "eyJhbGciOiJIUzI1NiIs…",
    "tokenType": "Bearer",
    "expiresIn": 28800,
    "user": { "id": "665f…", "employeeCode": "LT-0042", "fullName": "Asha Rao", "role": "EMPLOYEE", "status": "ACTIVE", "...": "UserDTO" }
  }
}
```

Errors: `400 VALIDATION_ERROR`, `401 INVALID_CREDENTIALS`, `429 RATE_LIMITED`.

---

### 3.3 `GET /auth/me`

`200 { "data": UserDTO }`. Errors: `401`.

---

### 3.4 `PATCH /auth/me/password`

Request:

```json
{ "currentPassword": "old-pass", "newPassword": "N3w-secure-pass" }
```

Password policy (`newPassword`): 8–72 bytes, at least one letter and one digit, must differ from `currentPassword`.

`200`: returns a **new** token, because `tokenVersion` was incremented and all older tokens, including the current one, are now invalid.

```json
{ "data": { "accessToken": "…", "tokenType": "Bearer", "expiresIn": 28800 } }
```

Errors: `400`, `401 UNAUTHENTICATED`, `401 INVALID_CURRENT_PASSWORD`, `429`.

---

### 3.5 `GET /employees` (ADMIN)

Query:

| Param | Rules |
|---|---|
| `search` | optional, 1–100 chars. Case-insensitive **contains** match on name, email or code. The input is regex-escaped, so `.*` or `(` match literally. |
| `status` | optional `ACTIVE` \| `INACTIVE` (default: all) |
| `role` | optional `ADMIN` \| `EMPLOYEE` |
| `department` | optional, exact match |
| `sort` | optional `employeeCode` \| `fullName` \| `createdAt`, prefix `-` for desc. Default `employeeCode`. `_id` is always added as a tiebreaker, so pages never overlap or skip rows. |
| `page`, `limit` | see §2.2 |

Inactive employees are included unless `status` is given. Unknown or repeated query parameters → `400`.

`200 { "data": UserDTO[], "meta": {…} }`. Errors: `400`, `401`, `403`.

---

### 3.6 `POST /employees` (ADMIN)

Request:

```json
{
  "employeeCode": "LT-0042",
  "fullName": "Asha Rao",
  "email": "asha.rao@lesstaxi.example",
  "password": "Temp-pass-123",
  "role": "EMPLOYEE",
  "department": "Operations",
  "designation": "Dispatcher",
  "phone": "+91 98765 43210",
  "joinedOn": "2026-03-01"
}
```

`role` defaults to `EMPLOYEE`. `department`, `designation`, `phone` and `joinedOn` are optional (omit them rather than sending empty strings). `password` follows the §3.4 policy. `joinedOn` must be a real calendar date (`2026-02-30` → 400). `status` is always `ACTIVE` on create, and any other key → 400.

`201 { "data": UserDTO }`, with a `Location: /api/v1/employees/{id}` header.

Errors: `400`, `401`, `403`, `409 DUPLICATE_EMAIL`, `409 DUPLICATE_EMPLOYEE_CODE`.

---

### 3.7 `GET /employees/:id` (ADMIN)

`200 { "data": UserDTO }`. Errors: `400` (bad id), `401`, `403`, `404`.

---

### 3.8 `PATCH /employees/:id` (ADMIN)

Partial update. At least one field is required. Allowed fields: `fullName`, `email`, `role`, `department`, `designation`, `phone`, `joinedOn`. Send `null` to clear an optional field.
**Not allowed** (→ 400): `employeeCode`, `password`, `status`, `tokenVersion`, any other key.

```json
{ "designation": "Senior Dispatcher", "role": "ADMIN" }
```

`200 { "data": UserDTO }`. Errors: `400`, `401`, `403`, `404`, `409 DUPLICATE_EMAIL`, `409 CANNOT_MODIFY_SELF` (demoting self), `409 LAST_ADMIN`.

An admin may update their own profile fields but not their own role. Because the caller is always an active admin, `LAST_ADMIN` can only occur when two admins act at the same moment. The guard is kept as a safety net.

---

### 3.9 `POST /employees/:id/deactivate` (ADMIN)

Body: `{}` (empty, strict). Deactivates the user, increments `tokenVersion`, and closes any open session with `closeReason: DEACTIVATION`.

`200`:

```json
{ "data": { "employee": { "...": "UserDTO, status INACTIVE" }, "closedSession": { "...": "AttendanceSessionDTO or null" } } }
```

Errors: `400`, `401`, `403`, `404`, `409 ALREADY_INACTIVE`, `409 CANNOT_MODIFY_SELF`, `409 LAST_ADMIN`.

Notes:
- The user's tokens stop working immediately (`tokenVersion` is incremented), and they can no longer log in.
- `closedSession` is closed at server time with `closedBy` = the calling admin.
- Concurrent requests for the same employee: one `200`, the rest `409 ALREADY_INACTIVE`.
- `409 ALREADY_INACTIVE` still closes any open session the inactive user may have left (repairs a half-finished deactivation).
- Steps run in a fixed order without a transaction (database design §6.3).

### 3.10 `POST /employees/:id/reactivate` (ADMIN)

Body `{}`. `200 { "data": UserDTO }`. Errors: `400`, `401`, `403`, `404`, `409 ALREADY_ACTIVE`.

### 3.11 `POST /employees/:id/reset-password` (ADMIN)

Body: `{ "newPassword": "Temp-pass-456" }` (§3.4 policy). Increments `tokenVersion`.
`204 No Content`. Errors: `400`, `401`, `403`, `404`.

---

### 3.12 `POST /attendance/check-in`

Body: `{}` (empty, strict. Any timestamp field → 400). The server sets `checkInAt` and `workDate`.

`201 { "data": AttendanceSessionDTO }` (status `OPEN`).

Errors: `401`, `409 ALREADY_CHECKED_IN` with `details: { "openSession": AttendanceSessionDTO }`.

### 3.13 `POST /attendance/check-out`

Body: `{}`. Closes the caller's open session.

`200 { "data": AttendanceSessionDTO }` (status `CLOSED`, `closeReason: EMPLOYEE`).

Errors: `401`, `409 NO_OPEN_SESSION`.

### 3.14 `GET /attendance/me/current`

`200 { "data": { "openSession": AttendanceSessionDTO | null, "today": { "workDate": "2026-03-02", "sessions": 2, "totalSeconds": 14295 } } }`

`today.sessions` counts all of today's sessions (open and closed). `today.totalSeconds` counts closed sessions only, and the UI adds live elapsed time for the open session. `openSession` may have started on an earlier work date (forgotten check-out, EC-08). In that case it does not appear in `today`. Query parameters → `400`.

### 3.15 `GET /attendance/me`

Query: `from`, `to` (`YYYY-MM-DD`, optional. Default: last 30 days ending today in `APP_TIMEZONE`. Requires `from ≤ to` and a span ≤ 366 days), `status` (optional), `page`, `limit`.

Sorted by `workDate` desc, then `checkInAt` desc, then `_id` (stable pages). There is no `employeeId` parameter: the caller only ever sees their own sessions, and sending one → `400`.

`200 { "data": AttendanceSessionDTO[], "meta": { page, limit, total, totalPages, from, to } }`. `meta.from`/`meta.to` are the resolved range, after defaults.

### 3.16 `GET /attendance` (ADMIN)

Query: `employeeId` (optional ObjectId), `from`, `to` (as §3.15), `status`, `page`, `limit`.

`200 { "data": AdminAttendanceSessionDTO[], "meta": { page, limit, total, totalPages, from, to } }`. Same sort and default range as §3.15. Deactivated employees' sessions are included, and their `employee.status` is `INACTIVE`. Errors: `400`, `401`, `403`.

### 3.17 `POST /attendance/:sessionId/force-close` (ADMIN)

Body `{}`. Closes the given session **at server time** with `closeReason: ADMIN`, `closedBy: admin`. An admin may use this on their own session, but normal check-out is the expected path.

`200 { "data": AdminAttendanceSessionDTO }`. Errors: `400`, `401`, `403`, `404`, `409 NO_OPEN_SESSION` (session already closed).

---

### 3.18 `GET /reports/attendance-summary` (ADMIN)

Query: `from`, `to` (**required**, `YYYY-MM-DD`, span ≤ 366 days), `employeeId` (optional), `department` (optional), `page`, `limit`.

`200`:

```json
{
  "data": [
    {
      "workDate": "2026-03-02",
      "employee": { "id": "665f…", "employeeCode": "LT-0042", "fullName": "Asha Rao", "status": "ACTIVE" },
      "sessions": 2,
      "totalSeconds": 27015,
      "firstCheckInAt": "2026-03-02T03:32:00.000Z",
      "lastCheckOutAt": "2026-03-02T12:01:40.000Z",
      "hasOpenSession": false,
      "exceedsMaxDuration": false
    }
  ],
  "meta": { "page": 1, "limit": 20, "total": 41, "totalPages": 3,
            "from": "2026-03-01", "to": "2026-03-31", "grandTotalSeconds": 1234567 }
}
```

Only days with at least one session appear. No "absent" rows (A-08). Field rules:
- Rows are sorted by `workDate` desc, then `employee.employeeCode` asc.
- `totalSeconds` counts closed sessions only (an open session adds 0).
- `lastCheckOutAt` is `null` when none of that day's sessions is closed.
- `hasOpenSession` is true if any session that day is still open.
- `exceedsMaxDuration` is true if that open session started more than `MAX_SESSION_HOURS` (default 16) before the current server time.
- `meta.total` and `meta.grandTotalSeconds` cover the whole range, not just the page.
- `employeeId` and `department` (exact match) can be combined, and a row must match both.
- Deactivated employees' days are included.
- Unknown query parameters → `400`.

### 3.19 `GET /reports/today` (ADMIN)

`200`:

```json
{
  "data": {
    "workDate": "2026-03-02",
    "activeEmployees": 48,
    "attendedToday": 31,
    "currentlyCheckedIn": [
      { "employee": { "id": "…", "employeeCode": "LT-0042", "fullName": "Asha Rao", "status": "ACTIVE" },
        "sessionId": "…", "checkInAt": "2026-03-02T08:10:00.000Z", "exceedsMaxDuration": false }
    ]
  }
}
```

## 4. Status code policy

- `201` for creates (employee, check-in). `200` for reads and state transitions that return a resource. `204` when nothing is returned.
- `401` means "who are you?" and `403` means "you can't do this".
- `409` covers every business-rule conflict (state or uniqueness). `422` is not used, to keep one code for validation (`400`).
- Admin routes check the role **before** validation, so an employee probing admin routes always gets `403` and learns nothing about the schema.
