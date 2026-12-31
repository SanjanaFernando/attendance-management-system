import { MongoMemoryReplSet } from 'mongodb-memory-server';
import type { TestProject } from 'vitest/node';

/**
 * Starts one in-memory MongoDB for the whole test run.
 * It is a single-node replica set, so transactions work (deactivation flow) and indexes behave like Atlas.
 * Each test file then uses its own database on it (see helpers/db.ts).
 */
export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const replSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: 'wiredTiger' },
  });

  project.provide('mongoUri', replSet.getUri());

  return async () => {
    await replSet.stop();
  };
}
