# LessTaxi HR & Attendance Management System

An internal tool where employees check in and out of work and administrators manage employee records and attendance reports.

**Stack:** Next.js (App Router, TypeScript) · Express + TypeScript · MongoDB Atlas (Mongoose) · JWT + bcrypt · Zod · REST under `/api/v1`

## Status

**Backend P0 API complete (T03–T14).** The backend serves:
- health, login (rate-limited) and `/auth/me`
- admin employee management: `GET/POST /employees`, `GET/PATCH /employees/:id`, `POST /employees/:id/deactivate`
- attendance: check-in, check-out, current status, own history (`/attendance/me`) and the admin list (`/attendance`)
- the admin summary report: `GET /reports/attendance-summary`

It also has a `seed:admin` script.

**Frontend (T15–T19).** A Next.js 16 app with:
- sign-in and session restore
- the employee dashboard (check-in/out with a live timer, today's sessions) and attendance history
- admin pages: employees (list, create, edit, deactivate), all attendance and the summary report
- a role guard on admin pages, and security headers (CSP etc.)

The security checklist was verified in T20 (`docs/05-security-design.md` §6). P1 items (reactivation, password changes, force-close, today overview) come next. Progress is tracked in [docs/07-implementation-roadmap.md](docs/07-implementation-roadmap.md).

## Development setup

Prerequisites: Node.js 22 LTS or later, npm 10 or later.

```bash
npm install                      # installs all workspaces
cp backend/.env.example backend/.env   # then fill in real values
npm run seed:admin -w backend    # once: creates the first admin
```

To run the app, start both in separate terminals and open http://localhost:3000:

```bash
npm run dev -w backend           # API on http://localhost:4000
npm run dev -w frontend          # web app on http://localhost:3000
```

The frontend calls `http://localhost:4000/api/v1` and shows times in `Asia/Kolkata` by default. Override either in `frontend/.env.local` (see `frontend/.env.example`). Keep `NEXT_PUBLIC_APP_TIMEZONE` equal to the backend's `APP_TIMEZONE`. The API only accepts browser calls from origins listed in `CORS_ORIGIN` (default `http://localhost:3000`).

| Command (from repo root) | Purpose |
|---|---|
| `npm run dev -w backend` | Run the API with auto-reload (reads `backend/.env`) |
| `npm run dev -w frontend` | Run the web app with hot reload |
| `npm run seed:admin -w backend` | Create the first admin from `SEED_ADMIN_*` in `backend/.env` (does nothing if an active admin exists) |
| `npm run build` | Build all workspaces (`backend/dist`, `frontend/.next`) |
| `npm start -w backend` | Run the compiled API (reads `backend/.env` if present) |
| `npm test` | Run all test suites (backend and frontend). No Atlas or `.env` needed: backend tests use an in-memory MongoDB. The first run downloads a `mongod` binary (~100 MB, cached afterwards). |
| `npm run typecheck` | Type-check both apps (the frontend generates Next route types first) |
| `npm run lint` | ESLint (backend: type-aware; frontend: `eslint-config-next`) |
| `npm run format` / `npm run format:check` | Prettier write / check |

Conventions:
- **Backend:** an ES module package (`"type": "module"`, TypeScript `NodeNext`), so relative imports use the `.js` extension (`import { x } from './x.js'`).
- **Frontend:** imports `@/…` from `frontend/src`.

## Documentation

| Document | Contents |
|---|---|
| [01 Requirements](docs/01-requirements.md) | Functional and non-functional requirements, roles, business rules, edge cases, **assumptions** |
| [02 Architecture](docs/02-architecture.md) | System and module structure, request lifecycle, dependencies |
| [03 Database design](docs/03-database-design.md) | Collections, indexes, constraints, atomic operations |
| [04 API specification](docs/04-api-specification.md) | Endpoints, request/response contracts, error codes |
| [05 Security design](docs/05-security-design.md) | Auth flows, authorization model, threat model, checklist |
| [06 Testing strategy](docs/06-testing-strategy.md) | Test pyramid, tooling, test catalogue including concurrency |
| [07 Implementation tasks](docs/07-implementation-roadmap.md) | Prioritised task list with dependencies |
| [ADRs](docs/adr/README.md) | Architecture decision records |
