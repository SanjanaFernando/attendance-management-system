# ADR-008: Vitest + Supertest + mongodb-memory-server

- Status: Accepted
- Date: 2026-12-31

## Context

CLAUDE.md requires unit and integration tests, including role permissions, ownership and concurrent check-ins. The concurrency guarantees come from real MongoDB indexes, which mocks can't reproduce.

## Decision

- **Vitest** for backend and frontend tests: native TypeScript/ESM, fast watch mode, and a Jest-compatible API.
- **Supertest** against the Express app exported by `createApp()`, with no network port.
- **mongodb-memory-server** in single-node **replica set** mode, giving a real `mongod` with real indexes and transactions. No Atlas is needed for tests.
- Indexes are awaited in setup. Collections are cleared between tests.

## Consequences

- Tests run offline and deterministically, and exercise real index behaviour.
- The first run downloads a `mongod` binary (about 100 MB, then cached). CI needs network access the first time.
- Slightly slower than mocked unit tests. That's acceptable at this size.

## Alternatives considered

- **Jest + ts-jest**: equally viable, but has more configuration for TS/ESM.
- **Mocked Mongoose models**: fast, but can't prove the concurrency invariants.
- **Shared Atlas test cluster**: slow, flaky, requires secrets in CI.
