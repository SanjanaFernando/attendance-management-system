# 06 — Testing Strategy

> **Status:** v1.1, matches the test suites as of T28. Related ADR: [ADR-008](adr/ADR-008-testing-stack.md).

## 1. Goals

- Prove the **business rules** (one open session, server timestamps, ownership, last admin) and the **security rules** (401/403 everywhere, no hash leaks).
- Cover both **successful and unsuccessful** paths for every endpoint.
- Run fully offline in seconds: `npm test` needs no Atlas connection and no running server.

## 2. Test pyramid

```mermaid
flowchart TB
    E2E["Manual E2E checklist (+ optional Playwright smoke)<br/>few"]
    INT["Backend integration tests<br/>Supertest → Express app → in-memory MongoDB<br/>most of the value"]
    UNIT["Unit tests<br/>pure functions, schemas, middleware, error mapping<br/>fast"]
    FE["Frontend component tests<br/>a handful of critical components"]
    E2E --> INT --> UNIT
    INT --- FE
```

The emphasis is deliberately on **integration tests**. Most of the risk in this system is the interplay between Express, Mongoose, indexes and authorization, and mocks would hide exactly those problems.

## 3. Tooling

| Tool | Use |
|---|---|
| Vitest | Test runner (backend and frontend). Native TS/ESM, fast. |
| Supertest | HTTP assertions against `app` (built by `createApp()`, no `listen`) |
| mongodb-memory-server (`MongoMemoryReplSet`, 1 node) | A real `mongod` in-process. Replica set mode makes transactions available, matching Atlas. The deactivation flow ended up not using one (ADR-007 amendment), but the harness keeps the option. |
| @testing-library/react + jsdom | Frontend component tests |
| (optional) Playwright | One smoke flow: login → check-in → check-out |

Test configuration: `BCRYPT_COST=4`, a fixed `JWT_SECRET`, `APP_TIMEZONE=Asia/Kolkata` (a non-UTC zone, so timezone bugs show up), and high rate limits, except in the rate-limit suite, which sets low ones.

## 4. Test environment and data

- `tests/global-setup.ts` (Vitest `globalSetup`) starts **one** single-node `MongoMemoryReplSet` per run and shares its URI through Vitest's `provide`/`inject`.
- Test files that need MongoDB call **`useTestDatabase()`** (`tests/helpers/db.ts`) at the top level. It is opt-in, so pure unit tests never connect.
  - `beforeAll`: connect through the production `connectDatabase()` to a **uniquely named database per file**, because files run in parallel. Then `await model.init()` for every registered model, so unique and partial indexes exist before any test.
  - `afterEach`: `deleteMany({})` on every collection. Collections and indexes are kept, so nothing has to be rebuilt.
  - `afterAll`: drop the database and disconnect.
- `tests/integration/test-harness.test.ts` proves the harness: it connects to a replica set, isolates each file's data, clears data between tests, supports transactions (commit and abort), and enforces a partial unique index under 10 concurrent inserts. It also maps a real E11000 through `toAppError`.
- Every integration suite sends requests through **`api(app)`** (`tests/helpers/api.ts`) instead of `request(app)`. It behaves the same, except that each response is checked for `passwordHash`, `tokenVersion` and bcrypt hashes (§6.8).
- Factories (`tests/helpers/factories.ts`, added with the models in T06/T09): `createUser({ role, status, ... })` and `createSession({ employeeId, status, checkInAt })`. Factories insert directly with models, so tests can set up historical sessions, which the API itself cannot do.
- `loginAs(user)` helper returns a bearer token through the real login endpoint (one test), or signs a token directly for speed (all other tests).
- Time control: services take the time from a tiny `clock.now()` module, so tests can stub it with `vi.spyOn(clock, 'now')` for midnight/DST cases without fake timers interfering with the Mongo driver.

## 5. Unit tests

| Area | Cases |
|---|---|
| `lib/time.toWorkDate` | UTC vs `Asia/Kolkata` around midnight. A DST zone (`Europe/London`) at the transition. Output format `YYYY-MM-DD`. |
| Duration helper / mapper | Closed session duration. Open session returns `null`. |
| Zod schemas | Login: normalises email, rejects password over 72 bytes. Create employee: code format, uppercasing, strict extra keys. Date range: `from > to`, span over 366, invalid dates (`2026-02-30`). ObjectId param. Empty check-in body rejects `checkInAt`. |
| `password.ts` | hash/compare round trip. Different hashes for the same password. |
| `jwt.ts` | sign/verify. Expired token. Wrong secret. `alg: none` token rejected. |
| `authorize` middleware | Allowed role calls `next()`. Other role produces `FORBIDDEN`. |
| `errorHandler` | AppError, ZodError, E11000 per index name, JWT error, unknown error (no stack in body), malformed JSON. |
| `user.mapper` | Output keys exactly match `UserDTO` (no `passwordHash`, `tokenVersion`, `_id`, `__v`). |
| Regex escape for search | `.*` and `(` are treated literally. |
| `config/env` | Missing `JWT_SECRET` throws. A short secret throws. An invalid timezone throws. |

## 6. Integration tests (Supertest)

### 6.1 Auth

| Case | Expect |
|---|---|
| Valid login | 200, token, `UserDTO`, no `passwordHash`, `lastLoginAt` set |
| Email with different case / spaces | 200 |
| Wrong password / unknown email / inactive user | 401 `INVALID_CREDENTIALS`, **identical bodies** |
| NoSQL operator in body (`{ "email": { "$ne": null } }`) | 400 |
| Over rate limit | 429 with `Retry-After` |
| `/auth/me` with no / malformed / expired / wrong-secret token | 401 |
| Token issued before deactivation | 401 |
| Token issued before password change | 401. The new token works. |
| Role demoted while token live | Next admin call returns 403 |
| Change password: wrong current / weak new / same as current | 401 / 400 / 400 |
| Change password: success | 200 with a new token, old token 401, new password logs in (`change-password.test.ts`) |
| Change password: two concurrent changes | One 200, one 401 |
| Change password: rate limit | 429 after MAX failed attempts, counted per user, successes not counted |
| Temporary password (FR-AUTH-07, `password-change-required.test.ts`) | An account created through the API logs in with `mustChangePassword: true`. `/auth/me` works. Check-in, check-out, own history and status, `/employees`, own employee record and `/reports/today` all return `403 PASSWORD_CHANGE_REQUIRED`, for a new admin too. A wrong temporary password keeps the flag. A successful change clears it, check-in then works, and later logins stay unflagged. An admin reset sets it again. Seeded users and documents without the field are not affected. |

### 6.2 Permission matrix (table-driven)

One parameterised suite (`tests/integration/permissions.matrix.test.ts`, T12) iterates over **every endpoint** × `{ no token, EMPLOYEE, ADMIN }` and asserts the expected class of status (`401` / `403` / allowed, never `5xx`). Each row declares the route's access level: `public`, `authenticated` or `admin`. Admin rows deliberately send invalid input, so a `403` proves the role check runs **before** validation. A coverage test walks the real router built by `createApiRouter()` (Express 5 `router.stack`, including nested module routers) and fails if any route lacks a row or any row lacks a route. Adding an endpoint therefore forces a decision about who may call it.

### 6.3 Ownership

| Case | Expect |
|---|---|
| Employee A's `/attendance/me` after both A and B have sessions | Only A's sessions |
| Employee A's check-out while only B has an open session | 409 `NO_OPEN_SESSION`, B's session untouched |
| Employee sends `employeeId` in check-in body or `/attendance/me` query | 400 (strict schema) |
| Employee calls `GET /attendance?employeeId=B` | 403 |
| Employee calls `POST /attendance/:id/force-close` on own or other session | 403 |

### 6.4 Employees (admin)

Create: success (201, `Location`, normalised email/code). Duplicate email (case-insensitive) → 409. Duplicate code → 409. Weak password → 400. Extra key `status` → 400.
List: pagination meta, search by partial name/code/email, filters, regex metacharacters are safe, `limit=101` → 400.
Get: 200 / 404 / invalid id 400.
Update: success. `employeeCode` in body → 400. Duplicate email → 409. Demote self → 409. Demote last admin → 409.
Deactivate: success with no open session. Success **with** an open session: session CLOSED, `closeReason=DEACTIVATION`, duration set, user's token now 401. Already inactive → 409. Self → 409. Last admin → 409. History still listed afterwards.
Reactivate: success, can log in again, pre-deactivation token still 401, history kept and no open session. Already active → 409. Concurrent → one 200. (`employees.reactivate-reset.test.ts`)
Reset password: 204, old token 401, new password logs in. Works on inactive users (sign-in only after reactivation). Own account → 409 `CANNOT_MODIFY_SELF`. Weak/extra keys → 400.

### 6.5 Attendance: functional

| Case | Expect |
|---|---|
| Check-in | 201, `status OPEN`, `checkInAt` ≈ server now (±2 s), `workDate` correct for `APP_TIMEZONE` |
| Check-in with `checkInAt` in body | 400, and no session created |
| Second check-in | 409 `ALREADY_CHECKED_IN` with `details.openSession` |
| Check-out | 200, `CLOSED`, `durationSeconds` equal to the stubbed elapsed time, `closeReason EMPLOYEE` |
| Check-out with no open session | 409 |
| Check-in → out → in → out on the same day | Two sessions. `/me/current.today` totals = sum. |
| Check-in at 23:50 local, check-out 00:20 next day | `workDate` = check-in date, duration 30 min |
| `/me` default range, custom range, `from > to`, span over 366 days | 200 / 200 / 400 / 400 |
| Sort order | `workDate` desc, `checkInAt` desc |
| Admin force-close of an open session | 200, `closeReason ADMIN`, `closedBy` = admin, employee can check in again |
| Force-close of an already closed session | 409. Unknown id → 404. |
| Force-close racing the employee's check-out (and a second force-close) | Exactly one 200 (`force-close.test.ts`) |

### 6.6 Attendance: concurrency (CLAUDE.md requirement)

| Case | Method | Expect |
|---|---|---|
| **Concurrent check-ins** | `Promise.all` of 10 parallel `POST /check-in` for the same user | Exactly **1 × 201** and **9 × 409**. `countDocuments({ employeeId, status: 'OPEN' }) === 1`. |
| Concurrent check-outs | 10 parallel `POST /check-out` with one open session | Exactly 1 × 200 and 9 × 409. Session `checkOutAt` set once. |
| Concurrent check-in + check-out | Open session present. Fire check-out and check-in together, repeated 20 times. | Invariant holds after each round: ≤ 1 OPEN session. No 500s. |
| Different users in parallel | 10 users each check in concurrently | 10 × 201, which shows the index is per employee and not global |
| Deactivate during check-in | Parallel deactivate + check-in | Final state: user INACTIVE and **no OPEN session** |

The last row checks for a real race: check-in passes `authenticate`, then deactivation commits and closes sessions, then the check-in insert lands. **Mitigation (implemented in T10):** after a successful insert, the check-in service re-reads the user's status. If the user is `INACTIVE`, it closes the session with `closeReason: DEACTIVATION` (and `closedBy` = the deactivating admin) and returns 401. `concurrency.test.ts` reproduces the race deterministically by deactivating the user inside the session insert. T11 adds the end-to-end version with the real deactivate endpoint (`employees.deactivate.test.ts`: 15 rounds of deactivate racing three check-ins, asserting INACTIVE and no open session after each). This only works if deactivation sets `INACTIVE` *before* closing sessions and does **not** wrap both steps in a transaction (database design §6.3).

**Last-admin race (fixed after T29).** The two last active admins deactivate or demote each other at the same moment. `last-admin.race.test.ts` makes this deterministic: it holds both requests' last-admin pre-checks until both have read (each sees two admins), then lets them write. Before the fix both requests returned 200 and left zero active admins. Now at least one gets `409 LAST_ADMIN` and at least one active admin always remains (database design §6.4). The same file checks that a demotion combined with a rejected field (duplicate email) keeps the admin role.

**Bug found by these tests (fixed in T10):** in the check-in/check-out race, a session could be closed with `checkOutAt` a few milliseconds *before* `checkInAt`. `closeOpenSession` now clamps `checkOutAt` to `checkInAt`, and `close-open-session.test.ts` holds a deterministic regression test.

The concurrency tests run against the real partial unique index (not mocks), which is why index creation is awaited in setup.

### 6.7 Reports

Summary: aggregates multiple sessions per day per employee correctly. Open sessions add 0 seconds and set `hasOpenSession`. `exceedsMaxDuration` is true for an open session older than `MAX_SESSION_HOURS`. Filter by `employeeId` and `department`. Deactivated employees' past days are still included. `from`/`to` are required. Pagination plus `grandTotalSeconds`.
Today (`today.test.ts`): counts and the `currentlyCheckedIn` list are correct. Inactive users are excluded from `activeEmployees` and `attendedToday`. "Today" follows `APP_TIMEZONE`. Forgotten sessions from earlier days are listed, oldest first, flagged past `MAX_SESSION_HOURS` (exact boundary tested).
CSV export (`summary-export.test.ts`): headers (`text/csv`, attachment filename, `no-store`), BOM and CRLF, exact rows in report order with local times, all rows (no pagination), filters, CSV-injection neutralised, header-only when empty, invalid ranges and pagination params → 400, employees → 403. `csv.test.ts` unit-tests quoting and the formula guard.

### 6.8 Cross-cutting

- Unknown route → 404 envelope. Malformed JSON → 400 `INVALID_JSON`. Body over 10 kB → 413.
- Every error response matches the envelope schema, including `requestId`.
- Helmet headers are present. `x-powered-by` is absent.
- **Leak guard:** the `api(app)` Supertest wrapper used by all suites fails the test if any response body contains a `"passwordHash":` or `"tokenVersion":` **property** (at any depth) or a bcrypt hash value (`\$2[aby]\$\d{2}\$`). Field names are matched as JSON keys rather than bare words, so a validation error that echoes a key the client sent (`Unrecognized key: "tokenVersion"`) is not a false positive. The guard itself is unit-tested (`tests/unit/helpers/leak-guard.test.ts`).

## 7. Frontend tests

**In place (T15–T19), Vitest unit tests of plain TypeScript (no DOM):**

| File | Covers |
|---|---|
| `api-client.test.ts` | URL/query building, bearer token, JSON bodies, envelopes, `ApiError` mapping (`NETWORK_ERROR`, `BAD_RESPONSE`), `Retry-After`, 401 → `onUnauthorized` only when a token was sent, abort |
| `auth-store.test.ts` | Session restore via `/auth/me`, revoked token → anonymous, API down → `unreachable` and retry, login/logout, 401 mid-session ends the session |
| `navigation.test.ts` | Role home pages, `safeNextPath` open-redirect guard, login error messages |
| `format.test.ts`, `dates.test.ts` | Company-timezone display, work dates, durations, live clock, today/month start, month end (leap years), month stepping across years, the report's month range (stops at today) |
| `nav-items.test.ts` | Sidebar links per role (no admin links or empty Admin section for employees), active-link matching for nested pages without false prefixes |
| `today-summary.test.ts` | Worked-today totals with live time, and forgotten sessions from earlier days |
| `employee-form.test.ts` | Client validation, create/patch bodies (changed fields only, `null` to clear), API error → field mapping |
| `error-message.test.ts` | User-facing messages, never raw server text |
| `security-headers.test.ts` | CSP directives (dev vs prod, HTTPS-only upgrade, API origin) and hardening headers |

`api-client.test.ts` also covers file downloads (`download()`, used by the CSV export) and that `401 INVALID_CURRENT_PASSWORD` does **not** sign the user out. `password-policy.test.ts` covers the client mirror of the password policy, and `generateTemporaryPassword`: 500 samples all meet the policy, with no look-alike characters, and all differ. A degenerate random source still gives a letter and a digit. `auth-store.test.ts` checks that a successful change clears `mustChangePassword`.

**Component tests (T25), Testing Library + jsdom, in `tests/components/`:**

Components render inside the real `AuthProvider` with an injected `AuthStore` whose `fetch` is a fake API (`render.tsx`), so the real API client, token handling and 401 logic run too. `next/navigation` is mocked where a component redirects. `api-client` itself is covered by its unit tests (bearer token, error envelope, 401 → logout).

| Component | Cases |
|---|---|
| `CheckInOutCard` | Check-in button with no session. Elapsed time and check-out when open. Button disabled while in flight, so a double click sends one request. Message on 409 (both directions). Generic message on 500. Warning for a session open since an earlier day. |
| `RequireRole` | Redirects an employee away from an admin page without rendering it. Renders for an admin. Renders nothing before the session is known. |
| `LoginForm` | Browser validation blocks invalid input before any request. Generic message on 401 (and the password is cleared), validation message on 400, wait time on 429. Trimmed email, redirect to the role's home or a safe `?next=`, external `?next=` ignored. Button disabled while signing in. |
| `ChangePasswordForm` | Client validation (no request). Same-as-current refused. Success stores the new token and clears the form. Wrong current password keeps the session. API field errors shown on the field. Rate limiting explained. |
| `AppShell` with a temporary password (`PasswordChangeRequired.test.tsx`) | Only the "Set your new password" screen is shown: no navigation, no page content. A successful change shows the app. A wrong temporary password keeps the screen and explains. Sign out works. An unflagged user sees the app directly. |
| `TemporaryPasswordField` | Starts hidden and empty. **Generate** fills in a password that meets the policy and shows it, and a second click gives a different one. Show/Hide toggles visibility. A typed password still works. |
| `ResetPasswordSection` | Policy enforced before calling the API. Confirmation dialog before sending; Cancel sends nothing and keeps the typed password. 204 → success message, field cleared. API errors shown. |
| `TodayOverview` | Counts and the checked-in list (oldest first, "Open too long", earlier-day sessions). Force-close only after confirming in the dialog (nothing is sent before), then reload. Cancel closes the dialog and sends nothing. 409 explained. Empty state. |
| `useAutoRefresh` | Refreshes on each interval while the tab is visible. Pauses while hidden and refreshes at once when shown again. Stops after unmount. |

## 7a. Browser smoke test (Playwright, T28)

`frontend/e2e/smoke.spec.ts`, run with `npm run test:e2e`:

| Test | Asserts |
|---|---|
| Wrong password | Error alert shown, still on `/login` |
| Login → check-in → check-out | Lands on `/dashboard`, the card goes *Not checked in → Checked in → Not checked in*, and after a reload *Sessions today* is 1 (so the state came from the server) |
| Temporary password (FR-AUTH-07) | A user with `mustChangePassword` sees only *Set your new password*, with no Check in button. After changing the password, the dashboard appears. |

`frontend/playwright.config.ts` starts two servers. `backend/scripts/e2e-server.ts` serves the API on :4100 with a fresh `MongoMemoryReplSet` and two seeded employees, one of them still holding a temporary password. A production build of the web app (`next build` into `.next-e2e`, then `next start`) serves on :3100. The test runs in Chromium only, with one worker. Nothing is shared with the dev setup (ports 3000/4000, `.env`, `.next`).

Demo data (`seed:demo`, T27) is covered by `backend/tests/integration/demo/seed-demo.test.ts`: it creates users and sessions, the sessions are valid, don't overlap and aren't in the future, a second run is idempotent, the script refuses production, and it refuses to touch a non-demo user holding a demo code.

## 8. Manual E2E checklist (before submission)

1. Seed admin → log in as admin → create an employee, using **Generate** for the temporary password.
2. Log in as the employee in another browser → you must set a new password first → check in → reload (status persists) → check out → check in again.
3. As admin: see the employee in "currently checked in" → force-close → the summary report shows two sessions.
4. Deactivate the employee while they're checked in → their next action redirects to login, and their session is closed.
5. As the employee, try an admin URL directly → redirected, and the API returns 403 (check in devtools).
6. Phone-sized viewport: dashboard usable.

## 9. Commands and coverage

```bash
npm test -w backend            # unit + integration
npm run test:coverage -w backend
npm test -w frontend           # unit + component projects
npx vitest run --project components   # (in frontend/) component tests only
```

Coverage target (guidance, not a gate): **≥ 80 % lines** for `src/modules/**/**.service.ts` and `src/middleware/**`. Coverage of `server.ts` and scripts isn't measured.

Every implementation task ends with running the relevant suites and reporting the actual output (CLAUDE.md).

## 10. Not tested (and why)

- Atlas-specific behaviour (network, TLS): covered by the manual run against Atlas.
- Load or performance testing: out of scope. The index design is reviewed instead.
- Visual regression: out of scope.
