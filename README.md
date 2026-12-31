# LessTaxi HR & Attendance Management System

An internal tool where employees check in and out of work and administrators manage employee records and attendance reports.

**Stack:** Next.js (App Router, TypeScript) · Express + TypeScript · MongoDB Atlas (Mongoose) · JWT + bcrypt · Zod · REST under `/api/v1`

## Status

**Backend P0 API complete (T03–T14).** The backend serves:
- health, login (rate-limited) and `/auth/me`
- admin employee management: `GET/POST /employees`, `GET/PATCH /employees/:id`, `POST /employees/:id/deactivate`
- attendance: check-in, check-out, current status, own history (`/attendance/me`) and the admin list (`/attendance`)
- the admin summary report: `GET /reports/attendance-summary`

It also has a `seed:admin` script. The frontend comes next (T15). Progress is tracked in [docs/07-implementation-roadmap.md](docs/07-implementation-roadmap.md).

## Development setup

Prerequisites: Node.js 22 LTS or later, npm 10 or later.

```bash
npm install                      # installs all workspaces
cp backend/.env.example backend/.env   # then fill in real values
```

| Command (from repo root) | Purpose |
|---|---|
| `npm run dev -w backend` | Run the API with auto-reload (reads `backend/.env`) |
| `npm run seed:admin -w backend` | Create the first admin from `SEED_ADMIN_*` in `backend/.env` (does nothing if an active admin exists) |
| `npm run build` | Compile all workspaces (`backend/dist`) |
| `npm start -w backend` | Run the compiled API (reads `backend/.env` if present) |
| `npm test` | Run all test suites. No Atlas or `.env` needed: tests use an in-memory MongoDB. The first run downloads a `mongod` binary (~100 MB, cached afterwards). |
| `npm run typecheck` | Type-check source, tests and scripts |
| `npm run lint` | ESLint (type-aware) |
| `npm run format` / `npm run format:check` | Prettier write / check |

Conventions: the backend is an ES module package (`"type": "module"`, TypeScript `NodeNext`), so relative imports use the `.js` extension (`import { x } from './x.js'`).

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
