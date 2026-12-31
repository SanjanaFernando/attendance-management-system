import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { afterAll, afterEach, beforeAll, inject } from 'vitest';
import { connectDatabase, disconnectDatabase } from '../../src/db/connect.js';
import { ensureIndexes } from '../../src/db/models.js';

/** Empties every collection but keeps the collections and their indexes. */
export async function clearCollections(): Promise<void> {
  await Promise.all(Object.values(mongoose.connection.collections).map((c) => c.deleteMany({})));
}

/**
 * Opt-in database for a test file. Call once at the top level of the file.
 * - beforeAll: connects to a fresh, uniquely named database and builds every registered model's indexes
 *   with the same ensureIndexes() the server uses at startup
 * - afterEach: empties all collections (tests within a file don't see each other's data)
 * - afterAll: drops the database and disconnects
 * Test files run in parallel, so each one gets its own database name.
 */
export function useTestDatabase(): void {
  beforeAll(async () => {
    const dbName = `test_${randomUUID().replaceAll('-', '').slice(0, 16)}`;
    await connectDatabase(inject('mongoUri'), { autoIndex: false, dbName });
    await ensureIndexes();
  });

  afterEach(async () => {
    await clearCollections();
  });

  afterAll(async () => {
    await mongoose.connection.dropDatabase();
    await disconnectDatabase();
  });
}
