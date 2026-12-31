import type { Server } from 'node:http';
import { createApp } from './app.js';
import { EnvValidationError, parseEnv } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './db/connect.js';
import { ensureIndexes } from './db/models.js';
import { logger, serializeError } from './lib/logger.js';

const SHUTDOWN_TIMEOUT_MS = 10_000;

async function main(): Promise<void> {
  const config = parseEnv(process.env);

  // Indexes are built explicitly (and awaited) instead of in the background, in every environment,
  // so the server never accepts requests before uniqueness constraints exist.
  await connectDatabase(config.MONGODB_URI, { autoIndex: false });
  logger.info('db.connected');
  await ensureIndexes();
  logger.info('db.indexes_ready');

  const app = createApp(config);
  const server = app.listen(config.PORT, () => {
    logger.info('server.started', { port: config.PORT, env: config.NODE_ENV });
  });

  registerShutdown(server);
}

function registerShutdown(server: Server): void {
  let shuttingDown = false;

  const shutdown = (signal: NodeJS.Signals): void => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info('server.stopping', { signal });

    const forceExit = setTimeout(() => {
      logger.error('server.shutdown_timeout');
      process.exit(1);
    }, SHUTDOWN_TIMEOUT_MS);
    forceExit.unref();

    server.close(() => {
      disconnectDatabase()
        .then(() => {
          logger.info('server.stopped');
          process.exit(0);
        })
        .catch((err: unknown) => {
          logger.error('db.disconnect_failed', serializeError(err));
          process.exit(1);
        });
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err: unknown) => {
  if (err instanceof EnvValidationError) {
    logger.error('config.invalid', { issues: err.issues });
  } else {
    logger.error('server.start_failed', serializeError(err));
  }
  process.exit(1);
});
