# 07 — Implementation Tasks

> **Status:** v1.3. All P0 tasks are done, including T01 (brief checked) and the tasks it produced (T30–T31). All P1 tasks (T22–T25, T32) and P2 tasks T26–T28 are done. T29 is ready to deploy by hand. Each task is a small, separately reviewable step (CLAUDE.md: never implement the whole application in one step). Work through the tasks in order. Every task ends with its tests run and a report of files changed, tests run and open issues.

**Priority:** **P0** = required, **P1** = should have, **P2** = optional. Finish all P0 tasks before starting P1 work.

## Tasks

| # | Task | Priority | Depends on | Done when | Status |
|---|---|:-:|---|---|:-:|
| T01 | Confirm the assignment brief against `01-requirements.md` §7. Update the docs if anything differs. | P0 | — | Assumptions confirmed or docs amended | ✅ brief checked (`01-requirements.md` v1.2, §9). It added FR-AUTH-07 and FR-UI-08 (T30, T31). |
| T02 | Root workspace, `backend/` package, TS strict, ESLint/Prettier, `git init`, `.gitignore`, `.env.example` | P0 | T01 | `npm run build -w backend` passes | ✅ |
| T03 | `config/env.ts` (Zod), `db/connect.ts`, `app.ts`/`server.ts`, helmet, CORS, JSON limit, request id + logger, `/health` | P0 | T02 | Health test green | ✅ |
| T04 | `AppError`, error catalogue, `errorHandler`, `notFound`, `validate` middleware | P0 | T03 | Error-mapping unit tests green | ✅ |
| T05 | Test harness: Vitest, `MongoMemoryReplSet` setup, per-file test databases, leak-guard wrapper | P0 | T03 | Sample integration test green | ✅ |
| T06 | `User` model + indexes + mapper, user test factory, `seed-admin` script | P0 | T05 | Duplicate-index tests green | ✅ |
| T07 | Auth: login (dummy-hash timing, generic errors), `authenticate` (tokenVersion/status), `authorize`, `/auth/me`, login rate limiting | P0 | T06 | Testing §6.1 tests green | ✅ |
| T08 | Employees: `POST/GET/GET:id/PATCH /employees` with search, filters, pagination, duplicate mapping, last-admin and self rules | P0 | T07 | Testing §6.4 create/list/get/update tests green | ✅ |
| T09 | `AttendanceSession` model + partial unique index, session test factory | P0 | T06 | Index exists in tests | ✅ |
| T10 | Check-in, check-out, `/attendance/me/current`, including the post-insert status re-check | P0 | T07, T09 | Testing §6.5 and **§6.6 concurrency** tests green | ✅ |
| T11 | Deactivate employee (status first, then open-session auto-close, tokenVersion++; sequential, no transaction, see ADR-007 amendment) | P0 | T08, T10 | Deactivation tests green | ✅ |
| T12 | Permission-matrix test suite covering all routes so far | P0 | T08, T10 | Matrix test green | ✅ |
| T13 | `GET /attendance/me` and admin `GET /attendance` with date-range validation | P0 | T10 | Tests green | ✅ |
| T14 | `GET /reports/attendance-summary` aggregation | P0 | T13 | Testing §6.7 tests green | ✅ |
| T15 | Frontend scaffold (Next.js, Tailwind), `api-client`, DTO types, `AuthProvider`, login page, authenticated layout | P0 | T07 | Manual login works. api-client tests green. | ✅ |
| T16 | Employee dashboard (`CheckInOutCard`, today's sessions) and attendance history page | P0 | T13, T15 | Manual E2E steps 1–2 | ✅ |
| T17 | Admin employees list/create/edit + deactivate UI (the reactivate action moves to T24, after its API in T22) | P0 | T11, T15 | Manual E2E steps 3–4 | ✅ |
| T18 | Admin attendance list + summary report pages | P0 | T14, T15 | Manual check | ✅ |
| T19 | CSP and security headers in Next.js, `RequireRole`, 401 → logout | P0 | T15 | Manual E2E step 5 | ✅ |
| T20 | Run the security checklist (`05-security-design.md` §6) and `npm audit` | P0 | T01–T19 | Checklist ticked | ✅ |
| T21 | README: setup, env, seed, run, test, known limitations. Docs synced with the implementation. | P0 | T20 | Fresh-clone run-through works | ✅ |
| T22 | Reactivate, admin reset-password, change own password (API) | P1 | T11 | Related tests green | ✅ |
| T23 | Force-close session, `GET /reports/today` (API) | P1 | T14 | Tests green | ✅ |
| T24 | Change-password page, reset-password and reactivate actions, today overview widget, responsive polish | P1 | T22, T23 | Manual check | ✅ |
| T25 | Frontend component tests (testing §7) | P1 | T16–T19 | Tests green | ✅ |
| T26 | CSV export of the summary report | P2 | T14 | Tests green | ✅ |
| T27 | `seed:demo` script with sample employees and sessions | P2 | T10 | Script runs idempotently | ✅ |
| T28 | Playwright smoke test (login → check-in → check-out) | P2 | T16 | Test green | ✅ |
| T29 | Deployment (e.g. Vercel + Render + Atlas) | P2 | T21 | App reachable. ADR-004 revisited. | ✅ deployment guide (`08-deployment.md`), `TRUST_PROXY` support, ADR-004 revisited. ⏳ the live deployment is done by hand in the provider websites. |
| T30 | Forced change of an admin-set temporary password (FR-AUTH-07): `mustChangePassword` flag, `403 PASSWORD_CHANGE_REQUIRED` in `authenticate` (on by default), "Set your new password" screen | P0 | T01, T11 | Integration, component and Playwright tests green | ✅ |
| T31 | Generate a temporary password in the create and reset forms (FR-UI-08) | P0 | T30 | Unit and component tests green | ✅ |
| T32 | Close the last-admin race: undo and refuse a write that leaves zero active admins (`03-database-design.md` §6.4) | P1 | T11 | Deterministic race test green | ✅ |

## Dependency overview

```mermaid
flowchart LR
    T01 --> T02 --> T03 --> T04
    T03 --> T05 --> T06 --> T07
    T06 --> T09
    T07 --> T08
    T07 --> T10
    T09 --> T10
    T08 --> T11
    T10 --> T11
    T08 --> T12
    T10 --> T12
    T10 --> T13 --> T14
    T07 --> T15
    T13 --> T16
    T15 --> T16
    T11 --> T17
    T15 --> T17
    T14 --> T18
    T15 --> T18
    T15 --> T19
    T19 --> T20 --> T21
    T01 --> T30 --> T31
    T11 --> T30
    T11 --> T32
```

## Risks and mitigations

| Risk | Mitigation |
|---|---|
| The brief differs from the assumptions | T01 comes first. The docs are cheap to change now. |
| `bcrypt` native build fails on Windows | Switch to `bcryptjs` (same API), noted in architecture §7 |
| `mongodb-memory-server` binary download blocked | Fall back to a local `mongod` via `MONGODB_URI` for tests |
| Scope creep (leave, shifts, payroll) | Explicitly out of scope (`01-requirements.md` §2) |

## Definition of done (every task)

1. The code follows the module layout in `02-architecture.md`.
2. Inputs are validated by Zod, and errors go through `AppError`.
3. Tests for the success **and** failure paths are written and **actually run**, with their output reported.
4. The docs are updated if a contract or decision changed (and an ADR is added if the decision was significant).
5. The task report lists files changed, tests run and open issues.
