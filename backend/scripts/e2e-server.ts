/**
 * Self-contained API for the Playwright smoke test (T28). Never touches a real database:
 * it starts a throwaway in-memory MongoDB replica set, seeds two employees (one still holding an
 * admin-set temporary password), and serves the API.
 * Usage: npm run e2e:server -w backend   (started automatically by `npm run test:e2e`)
 */
import { MongoMemoryReplSet } from 'mongodb-memory-server';
import { createApp } from '../src/app.js';
import { parseEnv } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/db/connect.js';
import { ensureIndexes } from '../src/db/models.js';
import { hashPassword } from '../src/lib/password.js';
import { User } from '../src/modules/users/user.model.js';

/** Must match frontend/e2e/smoke.spec.ts. Test-only credentials for a throwaway database. */
const E2E_EMPLOYEE = {
  email: 'e2e.employee@lesstaxi.test',
  password: 'E2e-passw0rd',
  fullName: 'E2E Employee',
  employeeCode: 'E2E-0001',
};

/** An employee an admin just created: they must replace the temporary password (FR-AUTH-07). */
const E2E_NEW_EMPLOYEE = {
  email: 'e2e.new@lesstaxi.test',
  password: 'E2e-temp-pass1',
  fullName: 'E2E Newstarter',
  employeeCode: 'E2E-0002',
};

async function main(): Promise<void> {
  const mongo = await MongoMemoryReplSet.create({ replSet: { count: 1 } });

  const config = parseEnv({
    NODE_ENV: 'development',
    PORT: process.env.E2E_API_PORT ?? '4100',
    MONGODB_URI: mongo.getUri('lesstaxi_e2e'),
    JWT_SECRET: 'e2e-only-secret-for-a-throwaway-in-memory-database',
    CORS_ORIGIN: process.env.E2E_WEB_ORIGIN ?? 'http://localhost:3100',
    BCRYPT_COST: '4',
    APP_TIMEZONE: process.env.APP_TIMEZONE ?? 'Asia/Kolkata',
  });

  await connectDatabase(config.MONGODB_URI, { autoIndex: false });
  await ensureIndexes();
  await User.create({
    email: E2E_EMPLOYEE.email,
    employeeCode: E2E_EMPLOYEE.employeeCode,
    fullName: E2E_EMPLOYEE.fullName,
    passwordHash: await hashPassword(E2E_EMPLOYEE.password, config.BCRYPT_COST),
    role: 'EMPLOYEE',
  });
  await User.create({
    email: E2E_NEW_EMPLOYEE.email,
    employeeCode: E2E_NEW_EMPLOYEE.employeeCode,
    fullName: E2E_NEW_EMPLOYEE.fullName,
    passwordHash: await hashPassword(E2E_NEW_EMPLOYEE.password, config.BCRYPT_COST),
    role: 'EMPLOYEE',
    mustChangePassword: true,
  });

  const server = createApp(config).listen(config.PORT, () => {
    console.log(`E2E API listening on http://localhost:${config.PORT}/api/v1`);
  });

  const stop = (): void => {
    server.close();
    void disconnectDatabase()
      .then(() => mongo.stop())
      .finally(() => process.exit(0));
  };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}

main().catch((err: unknown) => {
  console.error('E2E server failed to start:', err instanceof Error ? err.message : String(err));
  process.exit(1);
});
