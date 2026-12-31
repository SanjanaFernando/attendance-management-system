# ADR-001: Monorepo with two independent apps

- Status: Accepted
- Date: 2026-12-31

## Context

The stack is a Next.js frontend and an Express backend. Both are TypeScript and ship as one assignment submission. Reviewers should be able to clone the repo and run it with a couple of commands.

## Decision

One repository with `frontend/` and `backend/` as separate npm packages, tied together by **npm workspaces** for root-level convenience scripts (`dev`, `test`, `lint`). There is **no shared code package**. The frontend keeps its own DTO types, which mirror `docs/04-api-specification.md`.

## Consequences

- Simple tooling: no Turborepo/Nx, no TS project references, no build ordering.
- Each app can be deployed independently.
- DTO types are duplicated (about 50 lines) and can drift. The API spec is the source of truth, and integration tests pin the backend side.

## Alternatives considered

- **Shared `packages/contracts`** with Zod schemas used by both: removes duplication but adds build/transpile wiring to Next.js. That's poor value for the few shared types.
- **Next.js API routes as the backend**: contradicts the required Express backend.
- **Two repositories**: harder for reviewers.
