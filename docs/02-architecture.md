# 02 — Architecture

> **Status:** v1.2, matches the implementation as of T29. Related ADRs: [ADR-001](adr/ADR-001-monorepo-two-apps.md), [ADR-005](adr/ADR-005-layering-without-generic-repositories.md).

## 1. Goals that shape the architecture

1. **Correctness of attendance data**: integrity rules live in the database where possible (see `03-database-design.md`).
2. **Security by default**: the backend is the only authority, and the frontend is untrusted.
3. **Small and readable**: no microservices, message queues, caching layers or DI containers.
4. **Testable**: business logic sits in services that can be exercised through HTTP with an in-memory MongoDB.

## 2. System context

```mermaid
flowchart LR
    subgraph Client
        B[Browser<br/>Employee / Admin]
    end
    subgraph Frontend["frontend/ (Next.js App Router)"]
        UI[Pages & components]
        APIC[API client<br/>fetch wrapper]
    end
    subgraph Backend["backend/ (Express + TypeScript)"]
        R[Routes /api/v1]
        MW[Middleware<br/>auth · RBAC · validation · rate limit]
        C[Controllers]
        S[Services]
        M[Mongoose models]
        EH[Central error handler]
    end
    DB[(MongoDB Atlas)]

    B --> UI --> APIC -- "HTTPS JSON<br/>Authorization: Bearer" --> R
    R --> MW --> C --> S --> M --> DB
    C -. errors .-> EH
    S -. AppError .-> EH
```

The frontend is a pure client of the REST API. It holds **no** business rules that matter for security.

## 3. Repository layout

```text
/
├── backend/                 Express API (own package.json, tsconfig)
├── frontend/                Next.js app (own package.json, tsconfig)
├── docs/                    This documentation + ADRs
├── package.json             npm workspaces: convenience scripts only (dev, test, lint)
├── README.md
└── CLAUDE.md
```

Two independent apps share a repo through npm workspaces. They don't share a code package, because the cost (build wiring, tsconfig paths) isn't worth it for the few DTO types. The frontend keeps its own copy of the response types, and `04-api-specification.md` is the contract between them (ADR-001).

## 4. Backend

### 4.1 Layers and responsibilities

| Layer | Responsibility | Must NOT |
|---|---|---|
| **Routes** (`*.routes.ts`) | Map HTTP method + path to middleware chain + controller | Contain logic |
| **Middleware** | Authentication, role authorization, Zod validation, rate limiting, request id/logging | Query business data (except `authenticate` loading the current user) |
| **Controllers** (`*.controller.ts`) | Read the validated input, call one service function, shape the HTTP response (status code, envelope) | Touch Mongoose, make authorization decisions about ownership |
| **Services** (`*.service.ts`) | Business rules, orchestration, ownership enforcement, mapping DB errors to domain errors | Know about `req`/`res` |
| **Models** (`*.model.ts`) | Mongoose schema, indexes, document types | Contain business workflow |
| **Schemas** (`*.schemas.ts`) | Zod definitions for body/query/params, inferred TS input types | — |
| **Mappers** (`*.mapper.ts`) | DB document → public DTO (whitelist fields, so `passwordHash` can never leak) | — |

**Configuration reaches handlers through factories, not globals.** `createApp(config)` → `createApiRouter(config)` → `createAuthRouter(config)`, and middleware such as `authenticate({ jwtSecret })` and `loginRateLimit({...})` are built there. Services receive only the values they need (e.g. `AuthSettings { jwtSecret, jwtExpiresInSeconds, bcryptCost }`) and never read `process.env`, so tests can build an app with any secret or limit.

There is **no generic repository layer**. Services call Mongoose models directly, and complex queries such as the report aggregation sit in a dedicated function inside the module. Mongoose already is a data-access abstraction, and wrapping it again adds code without adding value at this size (ADR-005).

### 4.2 Request lifecycle

```mermaid
sequenceDiagram
    autonumber
    participant Cl as Client
    participant App as Express app
    participant Au as authenticate
    participant Az as authorize(role)
    participant V as validate(zod)
    participant Co as Controller
    participant Se as Service
    participant DB as MongoDB
    participant EH as errorHandler

    Cl->>App: HTTP request
    App->>App: helmet, cors, json(limit 10kb), requestId, logger
    App->>Au: Bearer token
    Au->>Au: verify JWT (HS256, exp)
    Au->>DB: load user by sub (status, role, tokenVersion)
    Au-->>App: req.auth = { userId, role }
    App->>Az: role allowed?
    App->>V: parse body/query/params (strict)
    V-->>App: req.validated
    App->>Co: handler
    Co->>Se: service(input, actor)
    Se->>DB: query / atomic update
    DB-->>Se: result or error
    Se-->>Co: DTO
    Co-->>Cl: 2xx { data, meta? }
    Note over Au,Se: Any thrown AppError / ZodError / Mongo error
    Au--)EH: next(err)
    Se--)EH: throw
    EH-->>Cl: 4xx/5xx { error: { code, message, details? } }
```

### 4.3 Modules

| Module | Contents |
|---|---|
| `auth` | login, me, change password; JWT issue/verify helpers |
| `users` (exposed as `/employees`) | user model, admin CRUD, deactivate/reactivate, admin password reset |
| `attendance` | session model, check-in/out, own history, admin list, force-close |
| `reports` | summary aggregation, today overview |
| `health` | liveness + DB ping |

### 4.4 Backend folder structure

```text
backend/
├── src/
│   ├── app.ts                    createApp(config): builds the Express app (no listen, no DB), used by tests
│   ├── server.ts                 connects DB, starts listening, graceful shutdown
│   ├── config/
│   │   └── env.ts                Zod-validated process.env → typed config (fails fast)
│   ├── db/
│   │   ├── connect.ts            mongoose.connect (strictQuery, autoIndex off), pingDatabase
│   │   ├── models.ts             registers all models + ensureIndexes() (awaited at startup)
│   │   └── errors.ts             duplicate-key detection, index name → error code map
│   ├── lib/
│   │   ├── logger.ts             one-line JSON logger (stdout/stderr)
│   │   ├── errors.ts             AppError + error code catalogue
│   │   ├── jwt.ts                sign/verify with fixed algorithm
│   │   ├── password.ts           bcrypt hash/verify (dummy hash for login timing added in T07)
│   │   ├── clock.ts              clock.now(): single source of server time (stubbable in tests)
│   │   ├── time.ts               toWorkDate / toLocalDateTime (instant, tz) via Intl, durationSeconds(from, to)
│   │   ├── csv.ts                RFC 4180 writer with BOM and CSV-injection guard (summary export)
│   │   ├── validation.ts         shared Zod schemas (objectId, idParams, emptyBody, email, employeeCode, fullName, password policy)
│   │   ├── pagination.ts         page/limit query shape → skip/limit + meta
│   │   ├── regex.ts              escapeRegex for user-supplied search terms
│   │   ├── date-range.ts         resolveDateRange (defaults, from ≤ to, ≤ 366 days), addDays
│   │   └── async-handler.ts      wraps async controllers (Express 5 makes this optional)
│   ├── middleware/
│   │   ├── authenticate.ts
│   │   ├── authorize.ts
│   │   ├── validate.ts
│   │   ├── rate-limit.ts
│   │   ├── request-context.ts    request id + structured log line
│   │   ├── not-found.ts
│   │   └── error-handler.ts
│   ├── modules/
│   │   ├── auth/        auth.routes.ts · auth.controller.ts · auth.service.ts · auth.schemas.ts
│   │   ├── users/       user.model.ts · user.mapper.ts · seed-admin.ts · users.routes.ts · users.controller.ts · users.service.ts · users.schemas.ts
│   │   ├── attendance/  attendance.model.ts · attendance.mapper.ts · attendance.routes.ts · attendance.controller.ts · attendance.service.ts · attendance.schemas.ts
│   │   ├── reports/     reports.routes.ts · reports.controller.ts · reports.service.ts · reports.schemas.ts
│   │   ├── demo/        seed-demo.ts (sample employees + sessions for seed:demo, T27)
│   │   └── health/      health.routes.ts
│   ├── routes.ts                 mounts module routers under /api/v1
│   └── types/express.d.ts        req.auth, req.validated typings
├── scripts/
│   ├── seed-admin.ts             creates first admin from env (idempotent)
│   ├── seed-demo.ts              sample data, refuses NODE_ENV=production (idempotent, T27)
│   └── e2e-server.ts             API + in-memory MongoDB for the Playwright smoke test (T28)
├── tests/
│   ├── setup.ts                  mongodb-memory-server lifecycle, index sync
│   ├── helpers/                  factories, login helper
│   ├── unit/
│   └── integration/
├── .env.example
├── tsconfig.json                 strict: true
└── package.json
```

### 4.5 Configuration (env)

Validated at startup with Zod. The process exits with a clear message if anything is missing or malformed.

| Variable | Example | Notes |
|---|---|---|
| `NODE_ENV` | `development` | `development` \| `test` \| `production` |
| `PORT` | `4000` | |
| `MONGODB_URI` | `mongodb+srv://…` | Atlas connection string |
| `JWT_SECRET` | 64 random bytes (base64) | min 32 chars, checked at startup |
| `JWT_EXPIRES_IN` | `8h` | One working shift |
| `BCRYPT_COST` | `12` | 10–14 allowed. Tests use 4. |
| `CORS_ORIGIN` | `http://localhost:3000` | Comma-separated allow-list |
| `APP_TIMEZONE` | `Asia/Kolkata` | IANA name, validated with `Intl`. Default `Asia/Kolkata`. |
| `MAX_SESSION_HOURS` | `16` | Report flag threshold |
| `LOGIN_RATE_LIMIT_MAX` | `5` | Per window per IP+email |
| `LOGIN_RATE_LIMIT_WINDOW_MIN` | `15` | |
| `TRUST_PROXY` | `0` | Reverse-proxy hops to trust for the client IP. `1` on Render (T29). |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` / `SEED_ADMIN_CODE` / `SEED_ADMIN_NAME` | | Used only by `seed-admin.ts` |
| `SEED_DEMO_PASSWORD` | | Used only by `seed-demo.ts` |

Env files load with Node's built-in `--env-file` flag, so there is no `dotenv` dependency.

### 4.6 Error handling

- One `AppError(code, httpStatus, message, details?)` class and a fixed catalogue of codes (see `04-api-specification.md` §2.4).
- Services throw `AppError`. They never build HTTP responses.
- The central `errorHandler` maps:
  - `AppError` → its status/code
  - `ZodError` → `400 VALIDATION_ERROR` with `details: [{ path, message }]`
  - Mongo duplicate key `E11000` → the matching `409` code (by index name, see `src/db/errors.ts`), with a fallback `409 CONFLICT`
  - Mongoose `CastError` / `ValidationError` → `400 VALIDATION_ERROR` (a safety net: Zod should catch these first)
  - Malformed JSON → `400 INVALID_JSON`. Body over 10 kB → `413 PAYLOAD_TOO_LARGE`. Other body-parser errors → `400 BAD_REQUEST`.
  - JWT errors are converted to `401 UNAUTHENTICATED` inside `authenticate` (T07), so the handler only sees `AppError`
  - anything else → `500 INTERNAL_ERROR`, with a generic message to the client and the full error logged with the request id
- Translation lives in a pure `toAppError(err)` function (unit-tested). `errorHandler` only logs 5xx errors and writes the envelope.
- `validate({ body, query, params })` parses all parts, reports every issue at once with prefixed paths (`body.email`), and stores results on `req.validated`, because Express 5's `req.query` is read-only. Controllers read typed values with `getValidated(req, schemas)`. A missing body is treated as `{}`.
- Stack traces are never sent to clients in any environment.

### 4.7 Logging

A small in-house middleware writes one JSON line per request (`requestId`, method, path, status, ms, userId if known) to stdout. It never logs bodies, `Authorization` headers or passwords. There's no logging library, because the needs are small. `pino` would be the first upgrade if needed.

## 5. Frontend

### 5.1 Approach

- Next.js App Router with TypeScript `strict`. **Client components** fetch from the Express API. Next.js server actions and route handlers are not used for business logic (one backend, one source of truth).
- Next.js **16.5** with React 19.3 and `cacheComponents` + `partialPrefetching` on (the `create-next-app` defaults). Every route is prerendered as a static shell, and data is fetched in the browser after hydration. Two rules follow from prerendering:
  - Browser-only state (`sessionStorage`) is read **only in effects**, never during render.
  - `useSearchParams()` / `usePathname()` would need a `<Suspense>` boundary, so the login page and the shell's redirect read `window.location` in handlers and effects instead. The one exception is the sidebar's active-link highlight (`features/auth/Sidebar.tsx`): it calls `usePathname()` inside a `<Suspense>` whose fallback renders the same links without a highlight, which keeps `/admin/employees/[id]` buildable.
- The access token is held in memory and mirrored to `sessionStorage`, so it survives a reload but not closing the tab. It's sent as `Authorization: Bearer` (ADR-004).
- **The session is an external store**, not React state. `AuthStore` (`features/auth/auth-store.ts`) holds the token, `status` (`loading | authenticated | anonymous | unreachable`) and the user, and owns the API client. React reads it with `useSyncExternalStore`, whose server snapshot is always `loading`, so prerendered HTML and the first client render agree. `AuthProvider` creates one store per app and calls `restore()` after mount, which confirms a saved token with `/auth/me`. `useAuth()` exposes `status`, `user`, `api`, `login`, `logout` and `retry`. The store takes injected storage and `fetch`, so its logic is unit-tested without React.
- Any 401 on a request that carried a token ends the session, whether the token expired, was revoked or the user was deactivated. A failed login does not.
- If the API is down while restoring, the token is kept and the shell offers **Retry** instead of logging the user out.
- `<AppShell>` (layout of the `(app)` route group) redirects anonymous users to `/login?next=…`. `next` is validated against open redirects (`lib/navigation.ts`).
- `<RequireRole role="ADMIN">` (layout of `/admin/*`) sends non-admins to their own home page. This is UX only: the API answers 403.
- `/admin/employees/[id]` reads its `params` inside `<Suspense>`, because without `generateStaticParams` params are request-time data under Cache Components. The route builds as Partial Prerender: a static shell with the employee streamed in.
- Security headers (CSP, `X-Frame-Options`, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, no `X-Powered-By`) come from `next.config.ts` via `lib/security-headers.ts` (security design T13/T19).
- Admin filters use an employee dropdown loaded with the API's largest page (100 employees, sorted by name). A searchable picker would replace it at larger sizes.
- Styling: Tailwind CSS v4 with design tokens as CSS variables in `app/globals.css`, and shadcn/ui components (on Radix primitives) copied into `components/ui/`. App-level building blocks (PageHeader, StatCard, DataTable, FilterBar, EmptyState, LoadingState, StatusBadge, ConfirmationDialog) are in `components/app/`. Motion is CSS only and respects `prefers-reduced-motion` (ADR-009).
- Shell: a sticky sidebar on `lg` screens and a top bar with a navigation sheet below that. The links come from one list, `features/auth/nav-items.ts`, filtered by role (UX only, as above).
- Overlays load on demand so they are not in every page's JavaScript: the mobile navigation sheet (`React.lazy`, preloaded when the pointer or focus reaches the menu button), the confirmation dialog (`useConfirmDialog()`, an awaitable replacement for `window.confirm`), and the admin part of the dashboard, which employees never download.
- Data fetching: a typed `apiClient` (`fetch` wrapper that adds the token, parses the envelope, throws a typed `ApiError`, and calls `logout()` on 401, except `401 INVALID_CURRENT_PASSWORD`, which rejects the input rather than the session). `download()` fetches files such as the CSV export with the same token and error handling. There's no React Query or SWR, because the screens are few and simple. Screens use one small hook, `useApiResource(key, load)` (`lib/use-api-resource.ts`):
  - it fetches when `key` changes, and `null` means wait;
  - `loading` is derived from whether the latest finished request matches the current key, so no state is set synchronously in effects;
  - the previous data stays visible while reloading;
  - stale requests are aborted.
- Live timers read a shared one-second clock store (`lib/clock.ts`, `useSyncExternalStore`) instead of calling `Date.now()` during render.
- Times are displayed in the **company timezone** (`NEXT_PUBLIC_APP_TIMEZONE`, default `Asia/Kolkata`, kept equal to the backend's `APP_TIMEZONE`). Work dates are formatted as calendar dates without any timezone shift. "Today" on the dashboard is the server's `today.workDate`, never the browser's date.

### 5.2 Routes

```mermaid
flowchart TD
    L["/login"] -->|both roles| D["/dashboard"]
    D --> H["/attendance"]
    D --> P["/account/password"]
    D -->|ADMIN| E["/admin/employees"]
    E --> EN["/admin/employees/new"]
    E --> ED["/admin/employees/[id]"]
    D -->|ADMIN| AA["/admin/attendance"]
    D -->|ADMIN| AR["/admin/reports"]
```

`/dashboard` is the home page for both roles. Everyone gets their own check-in/out card and today's sessions. Admins also get the team's Today overview (with force-close) and links to the admin pages. `/admin` redirects to `/dashboard` so old links keep working.

### 5.3 Frontend folder structure

```text
frontend/src/
├── app/
│   ├── login/page.tsx
│   ├── (app)/layout.tsx              authenticated shell (nav, RequireAuth)
│   ├── (app)/dashboard/page.tsx
│   ├── (app)/attendance/page.tsx
│   ├── (app)/account/password/page.tsx
│   └── (app)/admin/…                 RequireRole("ADMIN")
├── components/                       Field, Alert, Pagination, FullPageMessage
│   ├── ui/                           shadcn/ui components (ADR-009): button, card, input, label, native-select, badge, table, skeleton, alert-dialog, sheet, sonner
│   └── app/                          PageHeader, StatCard, DataTable, FilterBar, EmptyState, LoadingState, StatusBadge, ConfirmationDialog, InitialsAvatar
├── features/
│   ├── auth/                         AuthStore, AuthProvider/useAuth, AppShell, Sidebar, MobileNav/NavSheet, nav-items, LoginForm, RequireRole, ChangePasswordForm
│   ├── attendance/                   attendance-api, today-summary, CheckInOutCard, AttendanceStatus, SessionsTable, SessionStatusBadge
│   ├── employees/                    employees-api, employee-form, EmployeeFields, EmployeeDetail, ResetPasswordSection
│   └── admin/                        admin-api (sessions, summary, CSV, today, force-close), EmployeeSelect, TodayOverview, AdminPanel, DaySessions
└── lib/
    ├── api-client.ts                 typed fetch wrapper → ApiError (incl. NETWORK_ERROR / BAD_RESPONSE)
    ├── types.ts                      DTO types mirroring 04-api-specification.md
    ├── token-storage.ts              guarded sessionStorage access (injectable for tests)
    ├── navigation.ts                 homeFor(role), safeNextPath (open-redirect guard)
    ├── config.ts                     NEXT_PUBLIC_API_URL, NEXT_PUBLIC_APP_TIMEZONE
    ├── format.ts                     time / work date / duration / clock formatting
    ├── error-message.ts              ApiError → user-facing message (no raw server text)
    ├── use-api-resource.ts           keyed data loading hook
    ├── password-policy.ts            client mirror of the password policy (feedback only)
    ├── save-file.ts                  hands a downloaded Blob to the browser (CSV export)
    └── clock.ts                      shared ticking clock for live timers
```

## 6. Key flow: check-in

```mermaid
sequenceDiagram
    autonumber
    participant U as Employee (browser)
    participant API as POST /attendance/check-in
    participant S as attendance.service
    participant DB as attendance_sessions

    U->>API: Bearer token, empty body {}
    API->>S: checkIn(actor.userId)
    S->>S: now = new Date(), workDate = toWorkDate(now, APP_TIMEZONE)
    S->>DB: insertOne({ employeeId, status: OPEN, checkInAt: now, workDate })
    alt no open session exists
        DB-->>S: inserted
        S-->>API: SessionDTO
        API-->>U: 201 { data: session }
    else partial unique index violation (E11000)
        DB-->>S: duplicate key
        S->>DB: findOne({ employeeId, status: OPEN })
        S-->>API: AppError ALREADY_CHECKED_IN (details: open session)
        API-->>U: 409
    end
```

The service does **not** "check first, then insert". The insert is the check. That makes concurrent requests safe without transactions (ADR-003).

## 7. Dependencies and justification

### Backend runtime

| Package | Why |
|---|---|
| `express` (v5) | Required stack. v5 forwards rejected promises to the error handler natively. |
| `mongoose` | Required stack: schemas, indexes, validation |
| `zod` | Required: request and env validation |
| `bcrypt` | Required: password hashing. `bcryptjs` is the fallback if native build fails on Windows, with the same API. |
| `jsonwebtoken` | Required: JWT signing/verification |
| `helmet` | Secure HTTP headers in one line |
| `cors` | Origin allow-list for the separate frontend origin |
| `express-rate-limit` | Brute-force protection on auth endpoints (CLAUDE.md security requirement) |

### Backend dev

`typescript`, `tsx` (run TS in dev), `vitest`, `supertest`, `mongodb-memory-server`, `@types/*` (`@types/node` pinned to the Node 22 line to match the runtime), `eslint` + `@eslint/js` + `typescript-eslint` (type-aware rules, e.g. `no-floating-promises`), `eslint-config-prettier` (turns off ESLint rules that conflict with Prettier), `globals` (Node globals for the flat config), and `prettier` (at the repo root, shared by both apps).

Module system: the backend is an ES module package (`"type": "module"`, `module`/`moduleResolution: NodeNext`). `tsconfig.json` type-checks `src`, `tests` and `scripts` without emitting. `tsconfig.build.json` compiles `src` to `dist`.

### Frontend

`next`, `react`, `react-dom`, `tailwindcss` + `@tailwindcss/turbopack` (scaffolded defaults, Tailwind v4). Dev: `vitest` (two projects: `unit` in Node, `components` in jsdom), `@testing-library/react` with its required peer `@testing-library/dom`, and `jsdom`, added for the component tests (T25). `@testing-library/user-event` was deliberately not added: `fireEvent` covers the cases tested. `@playwright/test` (dev) runs the browser smoke test (T28). It is the only tool that drives a real browser against the real API, and its `webServer` option starts both apps for the test.

UI redesign (T30, ADR-009): `radix-ui` (accessible dialog, menu, sheet and tooltip primitives behind the shadcn/ui components), `class-variance-authority` + `clsx` + `tailwind-merge` (component variants, `cn()`), `lucide-react` (icons, imported per icon) and `sonner` (success toasts). Dev: `tw-animate-css` (CSS-only enter/exit animations). Framer Motion, react-hook-form, react-day-picker and TanStack Table were considered and deliberately not added. No other runtime dependencies are planned.

The repo-root `package.json` sets `"overrides": { "eslint": "^10.17.0" }`. Several plugins in `eslint-config-next` declare peer ranges that stop at ESLint 9, which made npm hoist ESLint 9 next to the workspaces' ESLint 10. The override keeps one ESLint 10 for both apps.

Any addition beyond these lists needs a one-line justification in the PR / task report.

## 8. Deployment (optional, A-12)

```mermaid
flowchart LR
    FE[Next.js<br/>Vercel or local :3000] -->|HTTPS| BE[Express<br/>Render/Railway or local :4000]
    BE --> AT[(MongoDB Atlas)]
```

The in-memory rate-limit store assumes a **single backend instance**. Running several instances would need a shared store (e.g. Redis). That limitation is documented and accepted.
