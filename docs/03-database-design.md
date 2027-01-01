# 03 — Database Design

> **Status:** v1.0, matches the implementation as of T21. Related ADRs: [ADR-002](adr/ADR-002-single-users-collection.md), [ADR-003](adr/ADR-003-partial-unique-index-open-session.md), [ADR-006](adr/ADR-006-work-date-and-timezone.md), [ADR-007](adr/ADR-007-soft-deactivation.md).

## 1. Overview

MongoDB Atlas via Mongoose. There are **two collections**:

| Collection | Purpose |
|---|---|
| `users` | Login identity **and** employee profile (admins and employees alike) |
| `attendance_sessions` | One document per check-in → check-out interval |

```mermaid
erDiagram
    USERS ||--o{ ATTENDANCE_SESSIONS : "records (employeeId)"
    USERS ||--o{ ATTENDANCE_SESSIONS : "force-closes (closedBy)"
    USERS ||--o{ USERS : "deactivates (deactivatedBy)"

    USERS {
        ObjectId _id PK
        string employeeCode UK "uppercase, immutable"
        string email UK "lowercase"
        string passwordHash "select:false"
        string fullName
        string role "ADMIN | EMPLOYEE"
        string status "ACTIVE | INACTIVE"
        string department "optional"
        string designation "optional"
        string phone "optional"
        date joinedOn "optional"
        int tokenVersion "default 0"
        bool mustChangePassword "default false"
        date lastLoginAt "nullable"
        date deactivatedAt "nullable"
        ObjectId deactivatedBy FK "nullable"
        date createdAt
        date updatedAt
    }

    ATTENDANCE_SESSIONS {
        ObjectId _id PK
        ObjectId employeeId FK
        string workDate "YYYY-MM-DD in APP_TIMEZONE"
        date checkInAt "server UTC"
        date checkOutAt "nullable, server UTC"
        string status "OPEN | CLOSED"
        int durationSeconds "nullable until closed"
        string closeReason "EMPLOYEE | ADMIN | DEACTIVATION, nullable"
        ObjectId closedBy FK "nullable"
        date createdAt
        date updatedAt
    }
```

Referencing rather than embedding: sessions grow without bound and are queried independently (date-range reports across all employees), so they live in their own collection and reference `users._id`.

## 2. `users` collection

| Field | Type | Required | Rules |
|---|---|:-:|---|
| `_id` | ObjectId | ✅ | |
| `employeeCode` | string | ✅ | trim, uppercase, `^[A-Z0-9-]{3,20}$`, **unique**, immutable (Mongoose `immutable: true` + not in update schema) |
| `email` | string | ✅ | trim, lowercase, valid email, max 254, **unique** |
| `passwordHash` | string | ✅ | bcrypt hash. `select: false`. Removed (with `tokenVersion`) in `toJSON`/`toObject` transforms. |
| `fullName` | string | ✅ | trim, 2–100 chars |
| `role` | enum | ✅ | `ADMIN` \| `EMPLOYEE`, default `EMPLOYEE` |
| `status` | enum | ✅ | `ACTIVE` \| `INACTIVE`, default `ACTIVE` |
| `department` | string | | trim, max 100 |
| `designation` | string | | trim, max 100 |
| `phone` | string | | trim, max 20, `^[0-9+\-() ]+$` |
| `joinedOn` | Date | | date only (stored at 00:00 UTC) |
| `tokenVersion` | number | ✅ | default `0`. Incremented on password change/reset and deactivation. |
| `mustChangePassword` | boolean | ✅ | default `false`. Set to `true` when an admin sets the password (create, reset). Cleared when the user changes it. While `true`, the API allows only `/auth/me` and change password (API spec §2.6). A missing value (documents created before the field) counts as `false`. |
| `lastLoginAt` | Date | | set on successful login |
| `deactivatedAt` | Date | | set on deactivation, cleared on reactivation |
| `deactivatedBy` | ObjectId → users | | admin who deactivated |
| `createdAt` / `updatedAt` | Date | ✅ | Mongoose `timestamps: true` |

Schema options: `strict: 'throw'` (unknown fields are a programmer error), `timestamps: true`, collection name `users`. With `strict: 'throw'`, changing `employeeCode` on a document makes `save()` reject. Update queries cannot change it either.

## 3. `attendance_sessions` collection

| Field | Type | Required | Rules |
|---|---|:-:|---|
| `_id` | ObjectId | ✅ | |
| `employeeId` | ObjectId → users | ✅ | immutable |
| `workDate` | string | ✅ | `YYYY-MM-DD`, derived from `checkInAt` in `APP_TIMEZONE` at insert. Immutable. |
| `checkInAt` | Date | ✅ | server time. Immutable. |
| `checkOutAt` | Date \| null | | set once on close |
| `status` | enum | ✅ | `OPEN` \| `CLOSED` |
| `durationSeconds` | number \| null | | computed at close: `floor((checkOutAt − checkInAt)/1000)` |
| `closeReason` | enum \| null | | `EMPLOYEE` \| `ADMIN` \| `DEACTIVATION` |
| `closedBy` | ObjectId \| null | | user who performed the close (self or admin) |
| `createdAt` / `updatedAt` | Date | ✅ | |

**Consistency rules** (Mongoose `pre('validate')` hook, applied on create and save):
- `OPEN`: `checkOutAt`, `durationSeconds`, `closeReason` and `closedBy` must all be empty.
- `CLOSED`: `checkOutAt` is required and must not be before `checkInAt`, `durationSeconds` must equal the whole seconds between them, and `closeReason` is required.
- The atomic check-out update (§6.2) sets all of these together in a single pipeline update, so the rule also holds for sessions closed that way.

Schema options: `strict: 'throw'`, `timestamps: true`, collection `attendance_sessions`. `employeeId`, `workDate` and `checkInAt` are immutable. `closedBy` is internal and not part of the session DTO.

**Why store `workDate` as a string?** Grouping and range filters by "company calendar day" become exact, index-friendly equality/range comparisons (`"2026-03-01" ≤ workDate ≤ "2026-03-31"`), with no timezone math at query time. See ADR-006.

**Why store `durationSeconds`?** Reports sum it directly. Its value is fixed at close time and never recomputed.

### 3.1 Session state machine

```mermaid
stateDiagram-v2
    [*] --> OPEN: check-in (server time)
    OPEN --> CLOSED: check-out (closeReason = EMPLOYEE)
    OPEN --> CLOSED: admin force-close (closeReason = ADMIN)
    OPEN --> CLOSED: user deactivated (closeReason = DEACTIVATION)
    CLOSED --> [*]
    note right of CLOSED: Terminal. No reopen,\nno timestamp edits.
```

## 4. Indexes

| Collection | Index | Options | Supports |
|---|---|---|---|
| users | `{ email: 1 }` | `unique`, name `uniq_email` | login lookup, duplicate prevention (BR-01) |
| users | `{ employeeCode: 1 }` | `unique`, name `uniq_employee_code` | duplicate prevention, code search |
| users | `{ status: 1, role: 1 }` | | last-active-admin check, status filter on employee list |
| attendance_sessions | `{ employeeId: 1 }` | `unique`, `partialFilterExpression: { status: "OPEN" }`, name `uniq_open_session_per_employee` | **one open session per employee** (BR-06), current-status lookup, check-out lookup |
| attendance_sessions | `{ employeeId: 1, workDate: -1, checkInAt: -1 }` | name `employee_workdate_checkin` | own history and per-employee reports (equality → range/sort) |
| attendance_sessions | `{ workDate: -1, checkInAt: -1 }` | name `workdate_checkin` | admin list and summary across all employees by date range |

Tests run `explain()` on the history and admin date-range queries and assert that the planner picks these two indexes (`tests/integration/attendance/attendance.model.test.ts`).

Notes:

- Index names are explicit so the error handler can map `E11000` errors to precise codes (`uniq_email` → `DUPLICATE_EMAIL`, `uniq_employee_code` → `DUPLICATE_EMPLOYEE_CODE`, `uniq_open_session_per_employee` → `ALREADY_CHECKED_IN`).
- `autoIndex` is **off** in every environment. Instead, `server.ts` (and `seed:admin`) call `ensureIndexes()` from `src/db/models.ts` after connecting and **wait for it before serving requests**. It runs `createIndexes()` for every registered model, which only adds missing indexes and never drops any (unlike `syncIndexes()`), so it is safe on an existing database. If an index can't be built, e.g. a unique index over existing duplicate emails, startup fails rather than running without the guarantee. Tests use the same function through `useTestDatabase()`.
- Unique indexes are declared only with `schema.index(..., { unique: true, name })`, never with `unique: true` on the field as well. Both together would create a second, auto-named index, and the error mapping relies on the names.
- No text index: employee search uses a case-insensitive, **escaped**, anchored regex on `fullName`, `email` and `employeeCode`, which is adequate for hundreds of rows.

## 5. Constraints: where each one is enforced

| Constraint | DB level | Application level |
|---|---|---|
| Unique email | unique index | Zod normalisation + friendly 409 |
| Unique employee code | unique index | Zod normalisation + friendly 409 |
| One open session per employee | **partial unique index** | service maps E11000 → 409 |
| Only one close of a session | atomic `findOneAndUpdate` with `status: OPEN` in the filter | 409 if no match |
| Server-generated timestamps | — | strict Zod schemas reject timestamp fields; service is the only writer |
| Employee code / checkInAt / workDate immutable | Mongoose `immutable: true` | not present in update schemas |
| At least one active admin | — | service check before deactivate/demote (see §6.4) |
| Enum values | Mongoose `enum` | Zod enums |
| No hard deletes | — | no delete endpoints or service functions exist |

## 6. Key operations

### 6.1 Check-in (atomic by constraint)

```ts
const now = new Date();
await AttendanceSession.create({
  employeeId: actorId,
  status: 'OPEN',
  checkInAt: now,
  workDate: toWorkDate(now, env.APP_TIMEZONE),
});
// E11000 on uniq_open_session_per_employee → AppError(ALREADY_CHECKED_IN)
```

**Deactivation race guard:** after a successful insert, the service re-reads the user's `status`. If the user was deactivated between `authenticate` and the insert, the new session is closed immediately (`closeReason: 'DEACTIVATION'`) and the request fails with `401`. This guarantees that an inactive user is never left with an open session (testing strategy §6.6).

### 6.2 Check-out (atomic conditional update)

```ts
const now = clock.now();
const session = await AttendanceSession.findOneAndUpdate(
  { employeeId: actorId, status: 'OPEN' },
  [
    { $set: {
        status: 'CLOSED',
        checkOutAt: { $max: [now, '$checkInAt'] },
        closeReason: 'EMPLOYEE',
        closedBy: actorId,
    } },
    { $set: {
        durationSeconds: { $floor: { $divide: [{ $subtract: ['$checkOutAt', '$checkInAt'] }, 1000] } },
    } },
  ],
  { returnDocument: 'after', updatePipeline: true }, // Mongoose 9 requires opting in to pipelines
);
// null → AppError(NO_OPEN_SESSION)
```

The aggregation-pipeline update computes the duration from the stored `checkInAt` in the same atomic step, so no read-modify-write race is possible. This is `closeOpenSession()` in `attendance.service.ts`, shared by check-out, force-close and deactivation.

**`checkOutAt` is clamped to `checkInAt`.** The concurrency tests found that a check-out can read the clock a few milliseconds *before* a concurrent check-in reads it, yet its update runs *after* the insert lands. Without the clamp, that session would end before it began. Such a race now produces a valid zero-length session (EC-07). Both instants still come from the app server's clock. MongoDB's `$$NOW` is deliberately not used, so the database server's clock and the app server's clock are never mixed.

### 6.3 Deactivation

1. Validate: target ≠ actor, and the target is not the last active admin.
2. `users.updateOne({ _id, status: 'ACTIVE' }, { status: 'INACTIVE', deactivatedAt: now, deactivatedBy: actor, $inc: { tokenVersion: 1 } })`.
3. Close any open session with the 6.2 pattern (`closeReason: 'DEACTIVATION'`, `closedBy: actor`).

Steps 2–3 run **in this order, without a transaction** (revised during T10). Together with the check-in race guard (§6.1) this covers every interleaving:
- A check-in that inserts **before** step 3 is closed by step 3.
- A check-in that inserts **after** step 2 then re-reads the user, sees `INACTIVE` and closes its own session.

A transaction would *open* a gap: a check-in could insert while the transaction is in progress (invisible to its step 3), then read the pre-commit `ACTIVE` status and return success, leaving an inactive user with an open session. Step 2 is conditional (`{ _id, status: 'ACTIVE' }`), so concurrent deactivations change the user, and `tokenVersion`, only once. Step 3 is idempotent (`closeOpenSession` returns `null` if nothing is open). If a deactivation fails between the steps, a retry gets `409 ALREADY_INACTIVE` but **first closes any leftover open session**, so no call to deactivate can leave an inactive user with an open session. Implemented in `deactivateEmployee()` (`users.service.ts`, T11).

### 6.4 Last-admin guard

A pre-check alone is not enough. When the last two active admins deactivate or demote each other at the same moment, both requests count two active admins, both write, and none is left. MongoDB has no constraint for "at least one document matches". A transaction doesn't help either: snapshot isolation allows this write skew, and deactivation must not run in a transaction anyway (§6.3). So the guard has two parts (`users.service.ts`):

1. **Pre-check (fast path).** Count the active admins and refuse with `LAST_ADMIN` if removing the target would leave none. This needs no write, so the usual refusal has no side effects.
2. **Re-check after the write.** Every write that removes an active admin (deactivation step 1, or the role change in a demotion) counts again. If the count is 0, it undoes its own write and refuses with `LAST_ADMIN`.

```ts
write → countDocuments({ role: 'ADMIN', status: 'ACTIVE' }) → if 0: undo, throw LAST_ADMIN
```

Whichever write drops the count to zero sees zero on its own re-check and undoes itself. So two admins removing each other at once may both be refused, but never both succeed. Details:

- **Deactivation.** The re-check runs before step 3 (closing the session), so a refused deactivation closes no session. The undo is conditional on this call's `deactivatedAt`/`deactivatedBy`. It keeps the `tokenVersion` increment, because restoring it could revive tokens that a concurrent admin password reset meant to revoke. The refused admin just signs in again.
- **Demotion.** `PATCH /employees/:id` first changes only the role (with the re-check), then applies the other fields. If that second write fails (for example `DUPLICATE_EMAIL`), the role is restored, so the request is still all or nothing.
- **Brief window.** Between a write and its undo, the target is briefly inactive or demoted. A request from that admin during those milliseconds gets `401` or `403`, as it would after a real deactivation or demotion. A check-in by that admin that lands in the window is closed by the check-in race guard (§6.1, `closeReason: DEACTIVATION`) and stays closed after the undo. The admin checks in again.

Tested deterministically in `tests/integration/employees/last-admin.race.test.ts` (testing strategy §6.6).

### 6.5 Summary report aggregation (sketch)

```js
[
  { $match: { workDate: { $gte: from, $lte: to }, ...(employeeId && { employeeId }) } },
  { $group: {
      _id: { employeeId: '$employeeId', workDate: '$workDate' },
      sessions: { $sum: 1 },
      totalSeconds: { $sum: { $ifNull: ['$durationSeconds', 0] } },
      firstCheckInAt: { $min: '$checkInAt' },
      lastCheckOutAt: { $max: '$checkOutAt' },
      hasOpenSession: { $max: { $eq: ['$status', 'OPEN'] } },
  } },
  { $lookup: { from: 'users', localField: '_id.employeeId', foreignField: '_id', as: 'employee',
      pipeline: [{ $project: { employeeCode: 1, fullName: 1, department: 1, status: 1 } }] } },
  { $unwind: '$employee' },
  { $sort: { '_id.workDate': -1, 'employee.employeeCode': 1 } },
  { $facet: { rows: [{ $skip: skip }, { $limit: limit }], total: [{ $count: 'n' }] } },
]
```

Open sessions contribute 0 seconds and set `hasOpenSession: true`, so totals never include speculative time. The service also computes `exceedsMaxDuration` for open sessions older than `MAX_SESSION_HOURS`.

## 7. Data lifecycle

- **Create:** Users are created by an admin or by the seed script. Sessions are created only by check-in.
- **Update:** User profile fields can be updated by an admin. A session can move only `OPEN → CLOSED`, once.
- **Delete:** Never deleted (BR-05). Deactivated users keep all sessions, and they still appear in reports for past dates, with an `INACTIVE` badge.

## 8. Example documents

```json
// users
{
  "_id": "665f1c…a1",
  "employeeCode": "LT-0042",
  "email": "asha.rao@lesstaxi.example",
  "passwordHash": "$2b$12$…",
  "fullName": "Asha Rao",
  "role": "EMPLOYEE",
  "status": "ACTIVE",
  "department": "Operations",
  "designation": "Dispatcher",
  "tokenVersion": 0,
  "lastLoginAt": "2026-03-02T03:31:10.120Z",
  "createdAt": "2026-03-01T09:00:00.000Z",
  "updatedAt": "2026-03-02T03:31:10.120Z"
}

// attendance_sessions
{
  "_id": "6660aa…f3",
  "employeeId": "665f1c…a1",
  "workDate": "2026-03-02",
  "checkInAt": "2026-03-02T03:32:00.000Z",
  "checkOutAt": "2026-03-02T07:30:15.000Z",
  "status": "CLOSED",
  "durationSeconds": 14295,
  "closeReason": "EMPLOYEE",
  "closedBy": "665f1c…a1",
  "createdAt": "2026-03-02T03:32:00.000Z",
  "updatedAt": "2026-03-02T07:30:15.000Z"
}
```

## 9. Seeding

`npm run seed:admin -w backend` reads `SEED_ADMIN_*` env vars, validates them (same email, code, name and password rules as the API), builds the indexes and creates an admin **only if no ACTIVE admin exists**. It is idempotent: a second run reports "already exists" and changes nothing. If every admin was deactivated, running it again is the recovery path. It never prints the password, and a clash with an existing user's email or code gives a clear error. The logic lives in `src/modules/users/seed-admin.ts` (tested against the in-memory database). `scripts/seed-admin.ts` is only a thin wrapper. An optional `seed:demo` script (P2) creates sample employees and sessions for reviewers.
