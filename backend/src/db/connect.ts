import mongoose from 'mongoose';

export interface ConnectOptions {
  /** Build indexes automatically when models are compiled. Off in production (indexes are synced explicitly). */
  autoIndex: boolean;
  /** Overrides the database name in the URI. Used by tests to give each test file its own database. */
  dbName?: string;
}

const PING_TIMEOUT_MS = 2_000;

export async function connectDatabase(uri: string, options: ConnectOptions): Promise<void> {
  // Only fields defined in a schema can be used in query filters.
  mongoose.set('strictQuery', true);

  await mongoose.connect(uri, {
    autoIndex: options.autoIndex,
    serverSelectionTimeoutMS: 10_000,
    ...(options.dbName === undefined ? {} : { dbName: options.dbName }),
  });
}

export async function disconnectDatabase(): Promise<void> {
  await mongoose.disconnect();
}

/** True when the connection is open and the server answers a ping within PING_TIMEOUT_MS. */
export async function pingDatabase(): Promise<boolean> {
  const db = mongoose.connection.db;
  if (mongoose.connection.readyState !== mongoose.ConnectionStates.connected || !db) {
    return false;
  }

  let timer: NodeJS.Timeout | undefined;
  const timeout = new Promise<false>((resolve) => {
    timer = setTimeout(() => resolve(false), PING_TIMEOUT_MS);
  });

  try {
    const ping = db.command({ ping: 1 }).then(() => true as const);
    return await Promise.race([ping, timeout]);
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}
