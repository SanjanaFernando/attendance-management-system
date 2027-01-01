# 05 — Security Design

> **Status:** v1.0, checklist verified in T20. Related ADR: [ADR-004](adr/ADR-004-jwt-bearer-with-token-version.md).

## 1. Principles

1. **The backend is the only authority.** Frontend role checks are UX only.
2. **Deny by default.** Every router is mounted behind `authenticate`, except `/health` and `/auth/login`. Admin routers add `authorize('ADMIN')` at router level, not per handler, so they can't be forgotten.
3. **Identity comes from the token, never from the request body.** Self-service endpoints take no user ID.
4. **Validate everything at the edge** with strict Zod schemas. Map DB documents to whitelisted DTOs on the way out.
5. **Secrets only in env.** `.env` is git-ignored and `.env.example` documents the keys with dummy values.

## 2. Authentication

### 2.1 Login flow

```mermaid
sequenceDiagram
    autonumber
    participant U as Browser
    participant RL as Rate limiter
    participant API as POST /auth/login
    participant S as auth.service
    participant DB as users

    U->>RL: { email, password }
    alt over limit
        RL-->>U: 429 RATE_LIMITED (Retry-After)
    end
    RL->>API: pass
    API->>API: Zod validate (email normalised, password ≤ 72 bytes)
    API->>S: login(email, password)
    S->>DB: findOne({ email }).select('+passwordHash')
    alt user not found
        S->>S: bcrypt.compare(password, DUMMY_HASH)  (equalise timing)
        S-->>U: 401 INVALID_CREDENTIALS
    else found
        S->>S: bcrypt.compare(password, passwordHash)
        alt mismatch OR status = INACTIVE
            S-->>U: 401 INVALID_CREDENTIALS (same message)
        else ok
            S->>DB: set lastLoginAt
            S->>S: sign JWT { sub, role, tv } HS256, exp 8h
            S-->>U: 200 { accessToken, expiresIn, user: UserDTO }
        end
    end
```

### 2.2 Authenticated request flow

```mermaid
flowchart TD
    A[Request] --> B{Authorization: Bearer?}
    B -- no --> X1[401 UNAUTHENTICATED]
    B -- yes --> C{jwt.verify<br/>algorithms: HS256<br/>exp valid?}
    C -- no --> X1
    C -- yes --> D[Load user by sub<br/>status, role, tokenVersion,<br/>mustChangePassword]
    D --> E{exists AND ACTIVE<br/>AND tokenVersion == tv?}
    E -- no --> X1
    E -- yes --> P{mustChangePassword AND route is not<br/>/auth/me or change password?}
    P -- yes --> X3[403 PASSWORD_CHANGE_REQUIRED]
    P -- no --> F[req.auth = userId, role from DB]
    F --> G{Route requires ADMIN?}
    G -- yes, role != ADMIN --> X2[403 FORBIDDEN]
    G -- no / ok --> H[Validate input → controller → service]
    H --> I{Service ownership rule<br/>e.g. filter by req.auth.userId}
    I --> J[2xx]
```

### 2.3 Token design

| Aspect | Decision |
|---|---|
| Type | JWT access token only. No refresh token (out of scope). |
| Algorithm | HS256 with `JWT_SECRET` (≥ 32 chars, checked at startup). `algorithms: ['HS256']` is passed explicitly to `verify`, which rules out `none` and algorithm confusion. |
| Claims | `sub` (user id), `role` (informational only), `tv` (tokenVersion), `iat`, `exp`. No PII. |
| Lifetime | 8 h (`JWT_EXPIRES_IN`). The user logs in again after expiry. |
| Revocation | A per-request DB lookup checks `status` and `tokenVersion`. Incrementing `tokenVersion` (password change, admin reset, deactivation) revokes all outstanding tokens immediately. |
| Role source | **The DB**, re-read on every request, so demotions take effect immediately. The `role` claim is used only by the frontend for initial routing. |
| Transport | `Authorization: Bearer` header. Because there's no cookie, CSRF does not apply. |
| Client storage | In memory plus `sessionStorage` (cleared when the tab closes). This leaves XSS exposure, mitigated in §4. ADR-004 covers the trade-off against httpOnly cookies. |
| Logout | Client-side: the token is discarded. Because tokens are short-lived and revocable through `tokenVersion`, a server logout endpoint isn't needed for the MVP. |

The per-request lookup costs one indexed `_id` read. That's acceptable at this scale, and it is what makes deactivation and role changes immediate.

### 2.4 Password handling

- bcrypt with cost `BCRYPT_COST` (default 12 in production, 4 in tests).
- Policy: 8–72 **bytes**, at least one letter and one digit. Inputs over 72 bytes are rejected, never truncated.
- `passwordHash` has `select: false`. DTO mappers whitelist fields, and `toJSON` transforms delete `passwordHash`/`tokenVersion` as a second line of defence. A test asserts that no response body contains `passwordHash` or `$2b$`.
- Passwords are never logged and never echoed back in errors.
- A dummy hash is compared when the user doesn't exist, which prevents user enumeration by timing.
- **Change own password** (`PATCH /auth/me/password`) requires the current password, is rate-limited per user (failed attempts only), and increments `tokenVersion`: every other session is signed out and the caller gets a new token. A wrong current password (`401 INVALID_CURRENT_PASSWORD`) does not end the session.
- **Temporary passwords must be replaced** (FR-AUTH-07). A password set by an admin (create or reset) sets `mustChangePassword`. Until the user changes it, `authenticate` refuses every route except `/auth/me` and change password with `403 PASSWORD_CHANGE_REQUIRED`. The check is on by default, and only those two routes opt out, so a route added later cannot skip it. The frontend's "Set your new password" screen is for usability only (API spec §2.6).
- **Generated temporary passwords.** The admin forms offer a Generate button: 12 characters from the browser's CSPRNG (`crypto.getRandomValues`, rejection sampling), without look-alike characters, always meeting the policy. The password is created in the admin's browser and sent once over HTTPS. It is never stored in plain text, and the employee must replace it.
- **Admin reset** sets a temporary password and increments `tokenVersion`. It is refused on the admin's own account (`409 CANNOT_MODIFY_SELF`), so a stolen admin token cannot set that account's password without knowing the current one.

## 3. Authorization model

**RBAC (two roles) plus ownership scoping.**

| Rule | Mechanism |
|---|---|
| Admin-only routers | `router.use(authenticate, authorize('ADMIN'))` on `/employees`, `/reports`, and admin routes in `/attendance` |
| Employees only touch their own attendance | Self routes never read an ID from the client. Services filter by `req.auth.userId`. |
| Employees cannot escalate | `PATCH /employees/:id` is admin-only. There is no self-update of `role`/`status`. Strict schemas reject extra keys (mass assignment). |
| Admin safety rails | No self-deactivation, self-demotion or self-reset via the admin reset. Last-admin guard. |
| Inactive users | Blocked at `authenticate`, before any handler runs. |
| Temporary passwords | Blocked at `authenticate` (`403 PASSWORD_CHANGE_REQUIRED`) until changed, except `/auth/me` and change password. |

## 4. Threat model and mitigations

Organised by the OWASP API Security Top 10 (2023), plus a few web-specific items.

| # | Threat | Where it could happen | Mitigation |
|---|---|---|---|
| T1 | **Broken object-level authorization** (API1) | An employee reads or edits another user's sessions by changing an ID | Self endpoints have no ID parameter. Admin endpoints require ADMIN. Integration tests cover each endpoint × role. |
| T2 | **Broken authentication** (API2) | Brute force, credential stuffing, weak tokens | Rate limiting: 5 failed attempts per IP+email (successes don't count, so legitimate users aren't locked out) and 50 attempts per IP per 15 min, checked before validation. Change-password: 5 failed attempts per user per 15 min (keyed on the verified user id). bcrypt, generic error messages, short-lived HS256 tokens with a strong secret, revocation through `tokenVersion` (deactivation, password change, admin reset), `Cache-Control: no-store` on token responses. |
| T3 | **Excessive data exposure** (API3) | `passwordHash` / `tokenVersion` leaking through `res.json(doc)` | Whitelisting DTO mappers, `select: false`, `toJSON` transform, regression test |
| T4 | **Unrestricted resource consumption** (API4) | Huge pages, huge date ranges, large bodies, bcrypt CPU exhaustion | `limit ≤ 100`, range ≤ 366 days, `express.json({ limit: '10kb' })`, password ≤ 72 bytes, rate limits on bcrypt endpoints |
| T5 | **Broken function-level authorization** (API5) | Employee calls admin endpoints | Router-level `authorize('ADMIN')`. Role check happens before validation. Table-driven permission tests. |
| T6 | **Mass assignment** (API3/6) | `role: "ADMIN"` or `status` smuggled into a body | Zod `.strict()` schemas. Explicit field picking in services. Mongoose `strict: 'throw'`. |
| T7 | **NoSQL injection** | `{ "email": { "$ne": null } }` in a body or query | Zod forces primitive types for every value that reaches a filter, so client input can never be an operator object. `strictQuery` drops filter keys that are not in the schema. Search strings are regex-escaped. Mongoose's global `sanitizeFilter` is deliberately **not** enabled: it would also neutralise the app's own `$gte`/`$in` operators unless each is wrapped in `mongoose.trusted()`, and a missed wrapper fails silently with wrong results. |
| T8 | **Attendance tampering** | Client supplies a fake check-in time | Server-only timestamps. Strict empty-body schemas. Immutable fields. No edit endpoint. |
| T9 | **Race conditions** | Double check-in creating two open sessions | Partial unique index plus an atomic conditional update for check-out (ADR-003). Concurrency tests. |
| T10 | **User enumeration** | Different errors or timings for unknown email vs wrong password vs inactive | One `INVALID_CREDENTIALS` response and a dummy-hash comparison |
| T11 | **Stale privileges** | Deactivated or demoted user keeps using an old token | Per-request user lookup (status, role, tokenVersion) |
| T12 | **JWT attacks** | `alg: none`, algorithm confusion, weak secret | Fixed algorithm list, secret length validated at startup, `exp` required |
| T13 | **XSS** (frontend) | Token theft from `sessionStorage` | React auto-escaping, no `dangerouslySetInnerHTML`, no third-party scripts. CSP from `next.config.ts` (T19):<br>- `default-src 'self'`<br>- `connect-src 'self' <API origin>`, so stolen data can't be sent to other origins<br>- `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`<br><br>Inline scripts and styles are allowed (`'unsafe-inline'`): every page is prerendered as static HTML, and Next.js inlines hydration scripts. Nonce-based CSP would require rendering every page per request, which is incompatible with prerendering (Next.js CSP guide). This is an accepted trade-off. The experimental SRI mode is the path to a stricter policy later. |
| T14 | **CSRF** | — | Not applicable: no cookies are used for auth. Revisit if ADR-004 switches to cookies. |
| T15 | **CORS misconfiguration** | Any origin can call the API with credentials | `cors({ origin: allowList })` from `CORS_ORIGIN`. No wildcard. `credentials: false`. |
| T16 | **Security misconfiguration** (API8) | Verbose errors, missing headers, `X-Powered-By` | `helmet()`, `app.disable('x-powered-by')`, generic 500s, no stack traces, env validated at startup |
| T17 | **Secrets exposure** | Committing `.env` or logging the secret or tokens | `.gitignore`, `.env.example` only, a logger that never prints headers or bodies |
| T18 | **Vulnerable dependencies** | Known CVEs | Minimal dependency list (see architecture §7), `npm audit` before submission, lockfiles committed |
| T19 | **Clickjacking** | Frontend embedded in an iframe | `X-Frame-Options: DENY` and `frame-ancestors 'none'`, sent on every page (T19) |
| T20 | **Admin lock-out** | Last admin deactivated or demoted | Last-admin guard plus the self-modification ban |
| T21 | **CSV / formula injection** | A name like `=HYPERLINK(…)` runs as a formula when an admin opens the CSV export | Text cells starting with `=`, `+`, `-`, `@`, tab or CR are prefixed with `'` (`backend/src/lib/csv.ts`, unit and integration tests). The export is admin-only and sent with `Cache-Control: no-store`. |

## 5. Known limitations (accepted for scope)

- The in-memory rate limiter is per process and resets on restart. A Redis store would be needed for multiple instances.
- Behind a reverse proxy (e.g. Render), the limiter keys on the client IP only if `TRUST_PROXY` is set to the number of proxy hops (T29). Otherwise every client shares the proxy's IP. The default `0` ignores `X-Forwarded-For` entirely, so a client can't spoof its IP to escape the limit when no proxy is in front. Both cases are tested in `tests/integration/auth/rate-limit.test.ts`.
- Tokens are not bound to a device. There are no refresh tokens and no "log out everywhere" button (a password change does achieve it).
- No MFA, no account lockout. Rate limiting is the brute-force control.
- When the last two active admins remove each other at the same moment, both requests can be refused with `LAST_ADMIN` (database design §6.4). The system never ends up with zero active admins. A refused deactivation still signs that admin out.
- `sessionStorage` tokens can be read by injected script. That risk is accepted given CSP and React escaping (ADR-004).

## 6. Security checklist (verified in T20, 2026-12-31)

| | Item | Evidence |
|:-:|---|---|
| ✅ | `.env` is git-ignored. `.env.example` has no real values. | `git check-ignore` passes for `backend/.env` and `frontend/.env.local`. No commit has ever touched `backend/.env`. The only tracked env files are the two `.env.example` files, which hold placeholders (`<user>:<password>`, `replace-with-…`). A credential scan of tracked and untracked files found no connection strings with passwords and no JWTs. |
| ✅ | Startup fails with a missing/short `JWT_SECRET` or invalid `MONGODB_URI`. | `tests/unit/config/env.test.ts` (missing and short secret, the placeholder secret, bad URI, secret never echoed). Also confirmed by running the server without env vars (T03). |
| ✅ | Every non-public route has a 401 test, and admin-only routes a 403 test. | `tests/integration/permissions.matrix.test.ts`: 14 routes × {no token, employee, admin}. Its coverage test fails if a route has no row. Admin rows prove the 403 comes before validation. |
| ✅ | No response contains `passwordHash`. | Every integration request goes through `api()` (`tests/helpers/api.ts`), which fails on a `passwordHash`/`tokenVersion` property or a bcrypt hash. The guard itself is tested in `tests/unit/helpers/leak-guard.test.ts`. |
| ✅ | Login error identical for unknown email / wrong password / inactive user. | `tests/integration/auth/login.test.ts` ("returns the same 401 body …"). The live run against Atlas showed similar timing (bcrypt cost 12 on both paths). |
| ✅ | Login rate limit returns 429. | `tests/integration/auth/rate-limit.test.ts`: per IP + email and per IP, with `Retry-After`. Changing the email's case doesn't bypass it. |
| ✅ | Exactly one open session under concurrency. | `tests/integration/attendance/concurrency.test.ts` (10 parallel check-ins → 1×201 + 9×409) and `employees.deactivate.test.ts` (deactivation racing check-ins) |
| ✅ | A deactivated user's existing token gets 401. | `tests/integration/auth/authenticate.test.ts` and `employees.deactivate.test.ts` ("rejects the user's existing token everywhere") |
| ✅ | `npm audit --omit=dev` reports no high/critical issues. | `npm audit --omit=dev`: **0 vulnerabilities**. The full `npm audit`, including dev tooling, also reports 0. |
| ✅ | `helmet` headers present. | `tests/integration/health.test.ts` ("sets helmet headers and hides x-powered-by") |
| ✅ | Frontend security headers (added in T19) | `frontend/src/lib/security-headers.ts` + `tests/unit/security-headers.test.ts`. Verified on `next start`: CSP, `X-Frame-Options: DENY`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, and no `X-Powered-By`, on static and dynamic routes. |

Configuration checked (non-secret values only): `BCRYPT_COST=12`, `JWT_SECRET` 44 chars, `CORS_ORIGIN=http://localhost:3000` (allow-list, no wildcard).

**Operational follow-ups outside the codebase:**
- Rotate the Atlas database user password that was shared during setup.
- Remove `SEED_ADMIN_PASSWORD` from `backend/.env` once the first admin exists.
- Change the seeded admin's password (now possible under **Password** in the app, T22/T24).
