import mongoose from 'mongoose';

// Registers every model. Import this module before calling ensureIndexes().
// Add new models here (e.g. attendance in T09).
import '../modules/users/user.model.js';

/**
 * Creates any missing indexes for all registered models and waits for them.
 * Uses createIndexes() (never drops indexes), so it is safe on an existing database.
 * Fails if an index cannot be built, e.g. a unique index over existing duplicates,
 * so the app never runs without its integrity guarantees.
 */
export async function ensureIndexes(): Promise<void> {
  await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).createIndexes()));
}
