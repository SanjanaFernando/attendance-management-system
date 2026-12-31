import mongoose, { Schema } from 'mongoose';
import { describe, expect, it } from 'vitest';
import { isDuplicateKeyError } from '../../src/db/errors.js';
import { toAppError } from '../../src/middleware/error-handler.js';
import { useTestDatabase } from '../helpers/db.js';

/**
 * Proves the test harness provides what later suites rely on:
 * a real replica set, per-file databases, cleanup between tests, transactions and partial unique indexes.
 */

// Throwaway model mirroring the "one open session per owner" index from ADR-003.
const probeSchema = new Schema({ owner: { type: String, required: true }, status: String });
probeSchema.index(
  { owner: 1 },
  { unique: true, partialFilterExpression: { status: 'OPEN' }, name: 'uniq_open_probe' },
);
const Probe = mongoose.model('HarnessProbe', probeSchema);

useTestDatabase();

describe('test database harness', () => {
  it('connects to a replica set, using a dedicated database for this file', async () => {
    expect(mongoose.connection.readyState).toBe(mongoose.ConnectionStates.connected);
    expect(mongoose.connection.name).toMatch(/^test_[0-9a-f]{16}$/);

    const hello = await mongoose.connection.db!.admin().command({ hello: 1 });
    expect(hello.setName).toEqual(expect.any(String));
  });

  it('builds model indexes before tests run', async () => {
    const indexes = await Probe.collection.indexes();
    expect(indexes.map((i) => i.name)).toContain('uniq_open_probe');
  });

  describe('cleanup between tests', () => {
    it('step 1: inserts a document', async () => {
      await Probe.create({ owner: 'cleanup', status: 'CLOSED' });
      expect(await Probe.countDocuments()).toBe(1);
    });

    it('step 2: starts with an empty collection, but indexes are kept', async () => {
      expect(await Probe.countDocuments()).toBe(0);
      const indexes = await Probe.collection.indexes();
      expect(indexes.map((i) => i.name)).toContain('uniq_open_probe');
    });
  });

  it('supports transactions (commit and abort)', async () => {
    const session = await mongoose.startSession();
    try {
      await session.withTransaction(async () => {
        await Probe.create([{ owner: 'tx-commit', status: 'CLOSED' }], { session });
      });

      await expect(
        session.withTransaction(async () => {
          await Probe.create([{ owner: 'tx-abort', status: 'CLOSED' }], { session });
          throw new Error('abort on purpose');
        }),
      ).rejects.toThrow('abort on purpose');
    } finally {
      await session.endSession();
    }

    expect(await Probe.countDocuments({ owner: 'tx-commit' })).toBe(1);
    expect(await Probe.countDocuments({ owner: 'tx-abort' })).toBe(0);
  });

  it('enforces a partial unique index under concurrent inserts', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => Probe.create({ owner: 'race', status: 'OPEN' })),
    );

    const fulfilled = results.filter((r) => r.status === 'fulfilled');
    const rejected = results.filter((r) => r.status === 'rejected');
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(9);
    for (const r of rejected) {
      expect(isDuplicateKeyError(r.reason, 'uniq_open_probe')).toBe(true);
    }
    expect(await Probe.countDocuments({ owner: 'race', status: 'OPEN' })).toBe(1);
  });

  it('only applies the partial index to matching documents', async () => {
    await Probe.create([
      { owner: 'many', status: 'CLOSED' },
      { owner: 'many', status: 'CLOSED' },
      { owner: 'many', status: 'OPEN' },
    ]);
    expect(await Probe.countDocuments({ owner: 'many' })).toBe(3);
  });

  it('maps a real driver duplicate-key error through toAppError without leaking the value', async () => {
    await Probe.create({ owner: 'secret-owner@example.com', status: 'OPEN' });
    const err: unknown = await Probe.create({
      owner: 'secret-owner@example.com',
      status: 'OPEN',
    }).catch((e: unknown) => e);

    const appError = toAppError(err);
    expect(appError.code).toBe('CONFLICT'); // index not in DUPLICATE_KEY_ERROR_CODES
    expect(appError.status).toBe(409);
    expect(appError.message).not.toContain('secret-owner');
  });
});
