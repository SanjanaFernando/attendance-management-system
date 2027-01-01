# LessTaxi HR & Attendance Management System

An internal tool for LessTaxi:
- **Employees** check in and out of work, as often as they need each day, and see their own attendance history.
- **Administrators** manage employee records, see everyone's attendance and run worked-time reports.

**Stack:** Next.js 16 (App Router, TypeScript, Tailwind, shadcn/ui) · Express 5 + TypeScript · MongoDB Atlas (Mongoose) · JWT + bcrypt · Zod · REST under `/api/v1`

## Contents

- [Features](#features)
- [Prerequisites](#prerequisites)
- [Setup](#setup)
- [Running the app](#running-the-app)
- [Testing and quality checks](#testing-and-quality-checks)
- [Configuration reference](#configuration-reference)
- [Project structure](#project-structure)
- [Known limitations](#known-limitations)
- [Deployment](#deployment)
- [Troubleshooting](#troubleshooting)
- [Documentation](#documentation)

## Features

**Employees** (and admins, who are employees too):
- Sign in with email and password. Someone whose password was set by an admin must choose their own password first, and the API blocks everything else until they do.
- Check in and check out from the dashboard. A live timer runs while checked in, and today's sessions and worked time are shown. The dashboard re-checks the server every minute and when the tab is shown again, so a session closed elsewhere (another tab, or an admin force-close) stops counting without a manual refresh.
- Multiple sessions per day are allowed, but only one can be open at a time. A database index enforces this, including when two tabs or devices click at the same moment.
- View their own history, filtered by date range and status.
- Change their own password. This signs out their other sessions.

**Administrators:**
- Employee management:
  - list employees, with search by name, email or code, filters and pagination;
  - create employees and edit their profile or role;
  - deactivate and reactivate an employee;
  - set a temporary password for an employee, typed or generated with one click (**Generate**, then **Copy**).
- Deactivating someone signs them out at once and closes their open session. Their history is kept.
- A "Today" overview on the dashboard (admins only): who is checked in right now (including sessions forgotten since an earlier day), how many attended today, and a **force-close** action for forgotten check-outs. The close time is always the server's.
- See all attendance, filtered by employee, dates and status.
- Run a summary report: worked time, sessions, and first in and last out per employee per day. Sessions that are still open, or open too long, are flagged. The report downloads as CSV.

**Security:**
- Passwords are hashed with bcrypt and never returned by the API.
- Roles and ownership are checked on the server for every request. Employees have no route that accepts another user's ID.
- All attendance timestamps come from the server.
- Every request is validated with Zod, and unknown fields are rejected.
- Login and change-password are rate-limited, and error messages don't reveal which emails exist.
- Tokens are revoked instantly on deactivation, password change and password reset.
- A temporary password set by an admin must be replaced at first sign-in. This is enforced by the API, not just the UI.
- CSV exports neutralise spreadsheet formulas in names (CSV injection).
- The frontend sends security headers, including a Content-Security-Policy.

Details: [docs/05-security-design.md](docs/05-security-design.md).

## Prerequisites

- **Node.js 22 LTS** or later and **npm 10** or later (`node -v`, `npm -v`).
- A **MongoDB database**, either of:
  - a MongoDB Atlas cluster (the free M0 tier is enough);
  - a local MongoDB 7+, e.g. `mongodb://127.0.0.1:27017/lesstaxi`.
- Running the tests needs **no database**. They use an in-memory MongoDB.

For Atlas you need:
- a **database user** with read and write access to the `lesstaxi` database;
- **Network Access** that allows your IP address;
- the connection string from **Connect → Drivers**, with `/lesstaxi` added as the database name before the `?`.

## Setup

Run all commands from the repository root.

**1. Install dependencies** (all workspaces):

```bash
npm install
```

**2. Configure the backend.** Copy the example file and fill in real values:

```bash
cp backend/.env.example backend/.env        # PowerShell: Copy-Item backend/.env.example backend/.env
```

You must change at least these:

| Variable | Value |
|---|---|
| `MONGODB_URI` | Your connection string, ending in `/lesstaxi?…` |
| `JWT_SECRET` | A random secret of at least 32 characters. Generate one with `node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"`. The placeholder from `.env.example` is refused. |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD` | The first admin's sign-in. The password needs 8–72 characters with at least one letter and one digit. |

The server checks every variable at startup and stops with a list of what's wrong. It names the variables but never prints their values.

**3. Create the first admin** (once):

```bash
npm run seed:admin -w backend
```

It prints `Admin created: …`. Run it again and it does nothing, because an active admin already exists. After this, **remove `SEED_ADMIN_PASSWORD` from `backend/.env`**. It is only read by this script. Once signed in, change the seeded password with **Change password** at the bottom of the sidebar (on phones, in the ☰ menu).

**Optional: sample data.** To try the app with realistic data, set `SEED_DEMO_PASSWORD` in `backend/.env` and run `npm run seed:demo -w backend`. It adds 8 sample employees (`*@demo.lesstaxi.example`, one of them deactivated) with two weeks of weekday sessions, some people checked in now, and one forgotten check-out that is flagged *Open too long*. Running it again changes nothing. It refuses to run with `NODE_ENV=production`.

**4. (Optional) Configure the frontend.** By default the frontend calls `http://localhost:4000/api/v1` and shows times in `Asia/Kolkata`. To change either, copy `frontend/.env.example` to `frontend/.env.local` and edit it. See [Configuration reference](#configuration-reference).

## Running the app

### Development (auto-reload)

Start each app in its own terminal:

```bash
npm run dev -w backend     # API on http://localhost:4000 (check http://localhost:4000/api/v1/health)
npm run dev -w frontend    # web app on http://localhost:3000
```

Open **http://localhost:3000** and sign in with the seeded admin. You land on the dashboard, which shows your own check-in card and, below it, the team's Today overview and links to the admin pages.
1. Create an employee under **Employees → New employee**.
2. Sign in as them in a private/incognito window. Sign-in lasts for that tab only.
3. Check in and out from their dashboard.

### Production build (locally)

```bash
npm run build              # backend → backend/dist, frontend → frontend/.next
npm start -w backend       # compiled API, reads backend/.env
npm start -w frontend      # optimised web app on http://localhost:3000
```

The frontend reads `NEXT_PUBLIC_*` variables **at build time**, so rebuild after changing them.

### Useful API checks

```bash
curl http://localhost:4000/api/v1/health
# {"data":{"status":"ok","db":"up","time":"…"}}
```

Every endpoint is documented in [docs/04-api-specification.md](docs/04-api-specification.md). The backend logs one line per request: method, path, status, duration and request id. Passwords and tokens are never logged.

All endpoints are also available in the public Postman workspace: [LessTaxi HR & Attendance API](https://go.postman.co/workspace/1996fd21-064c-4b6a-88e3-58d13b2f8c1f). Fork the collection from there to try it against the deployed API (`https://lesstaxi-api.onrender.com/api/v1`).

The same collection is in [docs/postman/](docs/postman/) for importing by hand. In Postman, choose **Import** and add `LessTaxi-HR-Attendance.postman_collection.json` and the two environment files: `LessTaxi-Local.postman_environment.json` (localhost) and `LessTaxi-Production.postman_environment.json` (the Render deployment). Select **LessTaxi Local** or **LessTaxi Production**, fill in the admin and employee credentials, then run the two **Auth → Login** requests. They save the tokens for every other request. If the API changes, regenerate the files with `node docs/postman/build-collection.mjs`.

## Testing and quality checks

| Command (from the repo root) | What it does |
|---|---|
| `npm test` | Runs all tests: backend unit and integration tests, frontend unit and component tests |
| `npm test -w backend` / `npm test -w frontend` | Runs one app's tests |
| `npm run lint` | ESLint (type-aware for the backend; `eslint-config-next` for the frontend) |
| `npm run typecheck` | TypeScript strict type check for both apps |
| `npm run format:check` / `npm run format` | Prettier check / fix |
| `npm run build` | Compiles both apps |
| `npm run test:e2e` | Playwright browser smoke test: login → check-in → check-out (see below) |

**Browser smoke test (Playwright).** Run `npx playwright install chromium` once (it downloads a browser of about 150 MB), then `npm run test:e2e`. The test starts its own stack: an API on port 4100 with a throwaway in-memory database and seeded test employee, and a production build of the web app on port 3100 (built into `frontend/.next-e2e`). It never touches your `.env`, your database or a running dev server.

**No Atlas or `.env` is needed for tests.** The backend tests start an in-memory MongoDB replica set through `mongodb-memory-server`. The first run downloads a `mongod` binary of about 100 MB, which is cached afterwards.

What the tests cover is described in [docs/06-testing-strategy.md](docs/06-testing-strategy.md):
- **Every route** under every role: anonymous, employee, admin and deactivated user.
- **Ownership:** employees can't reach anyone else's data.
- **Validation and error mapping**, plus a guard that fails any test whose response leaks a password hash.
- **Attendance edge cases:** midnight and timezone boundaries, a forgotten check-out, a check-in racing a deactivation.
- **Concurrency:** parallel check-ins, check-outs and deactivations.
- **The report aggregation.**
- **Frontend unit tests** for the API client, session handling, form logic, formatting and security headers.
- **Frontend component tests** (Testing Library + jsdom) for check-in/out, login, the admin role guard, change password, reset password and the today overview.

## Configuration reference

### Backend (`backend/.env`)

| Variable | Required | Default | Purpose |
|---|:-:|---|---|
| `MONGODB_URI` | ✅ | – | MongoDB connection string (`mongodb://` or `mongodb+srv://`) |
| `JWT_SECRET` | ✅ | – | Token signing secret, at least 32 characters |
| `CORS_ORIGIN` | ✅ | – | Comma-separated list of frontend origins allowed to call the API, e.g. `http://localhost:3000` |
| `NODE_ENV` | | `development` | `development`, `test` or `production` |
| `PORT` | | `4000` | API port |
| `JWT_EXPIRES_IN` | | `8h` | Token lifetime, e.g. `30m`, `8h` or `1d`. Users sign in again after it expires. |
| `BCRYPT_COST` | | `12` | bcrypt cost factor, 4–14. At least 10 is enforced in production. |
| `APP_TIMEZONE` | | `Asia/Kolkata` | IANA timezone that defines a work day |
| `MAX_SESSION_HOURS` | | `16` | Open sessions older than this are flagged "Open too long" in reports |
| `LOGIN_RATE_LIMIT_MAX` | | `5` | Failed logins allowed per IP and email per window. The per-IP limit is 10 times this. |
| `LOGIN_RATE_LIMIT_WINDOW_MIN` | | `15` | Rate-limit window in minutes |
| `TRUST_PROXY` | | `0` | Number of reverse proxies in front of the API, so the rate limiter sees real client IPs. Keep `0` locally. Use `1` on Render. |
| `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`, `SEED_ADMIN_CODE`, `SEED_ADMIN_NAME` | seed only | – | Used only by `npm run seed:admin` |
| `SEED_DEMO_PASSWORD` | demo seed only | – | Shared password for the sample users from `npm run seed:demo` |

### Frontend (`frontend/.env.local`, optional)

| Variable | Default | Purpose |
|---|---|---|
| `NEXT_PUBLIC_API_URL` | `http://localhost:4000/api/v1` | API base URL. It is also allowed in the Content-Security-Policy. |
| `NEXT_PUBLIC_APP_TIMEZONE` | `Asia/Kolkata` | Timezone for displaying times. **Keep it equal to the backend's `APP_TIMEZONE`.** |

`NEXT_PUBLIC_*` values are built into the browser bundle, so never put secrets in them.

**Secrets live only in `backend/.env`.** That file is git-ignored (only `.env.example` is tracked).

## Project structure

```text
.
├── backend/                 Express API (ES modules, TypeScript strict)
│   ├── src/
│   │   ├── config/          env validation (Zod)
│   │   ├── db/              connection, index creation, DB error mapping
│   │   ├── lib/             errors, logger, password, jwt, clock, time, validation helpers
│   │   ├── middleware/      authenticate, authorize, validate, rate limit, error handler…
│   │   ├── modules/         one folder per feature: routes → controller → service → model
│   │   │   ├── auth/
│   │   │   ├── users/       employees (admin) and the admin seed
│   │   │   ├── attendance/
│   │   │   ├── reports/
│   │   │   └── demo/        sample data for seed:demo
│   │   ├── app.ts           createApp(config): the Express app, used by the server and tests
│   │   ├── routes.ts        mounts every module under /api/v1
│   │   └── server.ts        entry point: env → DB → indexes → listen
│   ├── scripts/             seed-admin, seed-demo (sample data), e2e-server (for Playwright)
│   └── tests/               unit/ and integration/ (Vitest + Supertest + in-memory MongoDB)
├── frontend/                Next.js app
│   ├── src/
│   │   ├── app/             routes: /login, (app)/dashboard, (app)/attendance, (app)/admin/…
│   │   ├── features/        auth, attendance, employees, admin (components and API calls)
│   │   ├── components/      shared UI: ui/ (shadcn/ui), app/ (PageHeader, DataTable…), Alert, Field, Pagination
│   │   └── lib/             api-client, types, formatting, dates, security headers
│   ├── tests/               unit/ and components/ (Vitest)
│   └── e2e/                 Playwright smoke test
└── docs/                    requirements, architecture, database, API, security, testing, tasks, ADRs
```

Conventions:
- **Backend:** an ES module package (`"type": "module"`, TypeScript `NodeNext`), so relative imports use the `.js` extension (`import { x } from './x.js'`).
- **Frontend:** imports `@/…` from `frontend/src`.
- **Layering:** business logic lives in services, never in routes or controllers. Architecture: [docs/02-architecture.md](docs/02-architecture.md).

## Known limitations

Every requirement in the assignment brief is built. [docs/01-requirements.md](docs/01-requirements.md) §9 maps each item in the brief to where it is implemented. All P0 and P1 tasks are done, plus the P2 tasks T26–T28 (CSV export, demo data, browser smoke test), and the deployment guide (T29) is written. Task status is in [docs/07-implementation-roadmap.md](docs/07-implementation-roadmap.md).

**By design:**
- **Seeded accounts don't have to change their password.** `seed:admin` and `seed:demo` take the password from environment variables, so it isn't a temporary one an admin handed out. To see the forced change, sign in as an admin, create an employee, and sign in as that employee.
- **Sign-in is per browser tab.** The token is kept in `sessionStorage`, so closing the tab signs you out, and a new tab asks you to sign in again. Tokens expire after `JWT_EXPIRES_IN` (8 h), and there are no refresh tokens. See [ADR-004](docs/adr/ADR-004-jwt-bearer-with-token-version.md).
- **Forgotten check-outs are not closed automatically.** An admin force-closes them from the Today overview. Until then the report flags them as "Open too long" after `MAX_SESSION_HOURS`, and their time counts only once they are closed (A-07).
- **Admins can't reset their own password** through the admin reset. They use change password, which requires the current one, so a stolen admin token can't take over the account's password.
- **Rate-limit counters (login, change password) are in memory.** They reset when the API restarts, and are not shared between several API instances.
- **One company timezone** (`APP_TIMEZONE`) defines every work day. A session belongs to the day it **started** on, even if it ends after midnight.
- **Reports list only days with attendance.** There are no "absent" rows, because no shift schedule exists.
- **The employee filter** on the Attendance and Reports pages lists the first 100 employees by name.
- **The live timer** on the dashboard uses the browser's clock. Recorded times always come from the server.
- **The Content-Security-Policy allows inline scripts** (`'unsafe-inline'`). Next.js needs this for statically pre-rendered pages without nonces. The trade-off is in [docs/05-security-design.md](docs/05-security-design.md).

## Deployment

The app deploys through the provider websites, with no CLI needed: **MongoDB Atlas** (database), **Render** (API) and **Vercel** (web app). The step-by-step guide, including the environment variables for each service and the first-admin clean-up, is in [docs/08-deployment.md](docs/08-deployment.md).

## Troubleshooting

| Symptom | Likely cause and fix |
|---|---|
| The API stops with `Invalid environment configuration` | The message lists each bad variable and rule. Fix `backend/.env`, and make sure `JWT_SECRET` isn't the example placeholder. |
| `Server selection timed out`, `querySrv ENOTFOUND` or `bad auth` on start | Atlas: your IP isn't in **Network Access**, the cluster host in `MONGODB_URI` is wrong, or the user or password is wrong. URL-encode special characters in the password. |
| The web app shows *"Cannot reach the server"* | The API isn't running, `NEXT_PUBLIC_API_URL` is wrong, or the frontend's origin isn't in `CORS_ORIGIN` (the scheme, host and port must match exactly). |
| `EADDRINUSE` | Port 4000 or 3000 is already in use. Stop the other process, or change `PORT` (backend) or use `npm run dev -w frontend -- -p 3001`. If you change ports, update `CORS_ORIGIN` and `NEXT_PUBLIC_API_URL` to match. |
| *"Too many attempts. Please try again in N minutes."* | The login rate limit. Wait, or restart the API in development. |
| Changed `NEXT_PUBLIC_*` values have no effect | Restart `next dev`, or rebuild for `next start`. |
| The first `npm test` hangs on downloading | `mongodb-memory-server` is fetching `mongod`. On a restricted network, set `MONGOMS_SYSTEM_BINARY` to the path of a local `mongod`. |
| `npm install` fails building `bcrypt` | `bcrypt` ships prebuilt binaries for Node 22 on Windows, macOS and Linux. Check you are on Node 22+. Otherwise install your platform's C++ build tools. |
| Postman returns 404 for a correct-looking URL | Check for a trailing space or newline in the URL. It shows up in the API log as `%0A` or `%20`. |

## Documentation

| Document | Contents |
|---|---|
| [01 Requirements](docs/01-requirements.md) | Functional and non-functional requirements, roles, business rules, edge cases, design decisions, **traceability to the assignment brief** |
| [02 Architecture](docs/02-architecture.md) | System and module structure, request lifecycle, frontend design, dependencies |
| [03 Database design](docs/03-database-design.md) | Collections, indexes, constraints, atomic operations |
| [04 API specification](docs/04-api-specification.md) | Endpoints, request/response contracts, error codes |
| [Postman workspace](https://go.postman.co/workspace/1996fd21-064c-4b6a-88e3-58d13b2f8c1f) | Public workspace with every endpoint, ready to fork and run ([local copy](docs/postman/)) |
| [05 Security design](docs/05-security-design.md) | Auth flows, authorization model, threat model, verified checklist |
| [06 Testing strategy](docs/06-testing-strategy.md) | Test pyramid, tooling, test catalogue including concurrency |
| [07 Implementation tasks](docs/07-implementation-roadmap.md) | Task list with priorities, dependencies and status |
| [08 Deployment](docs/08-deployment.md) | Step-by-step Atlas + Render + Vercel deployment through the websites |
| [ADRs](docs/adr/README.md) | Architecture decision records |
