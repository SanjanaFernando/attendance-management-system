/**
 * Creates the first admin from SEED_ADMIN_* variables in backend/.env.
 * Usage: npm run seed:admin -w backend
 * Safe to run repeatedly: it does nothing if an active admin already exists. Never prints the password.
 */
import { EnvValidationError, parseEnv } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/db/connect.js';
import { ensureIndexes } from '../src/db/models.js';
import { parseSeedAdminInput, seedAdmin, SeedAdminError } from '../src/modules/users/seed-admin.js';

async function main(): Promise<number> {
  const config = parseEnv(process.env);
  const input = parseSeedAdminInput(process.env);

  await connectDatabase(config.MONGODB_URI, { autoIndex: false });
  try {
    await ensureIndexes();
    const result = await seedAdmin(input, { bcryptCost: config.BCRYPT_COST });

    if (result.created) {
      console.log(`Admin created: ${result.email} (${result.employeeCode}), id ${result.userId}`);
      console.log('Log in with SEED_ADMIN_PASSWORD, then change it.');
    } else {
      console.log('An active admin already exists. Nothing was changed.');
    }
    return 0;
  } finally {
    await disconnectDatabase();
  }
}

main()
  .then((code) => process.exit(code))
  .catch((err: unknown) => {
    if (err instanceof EnvValidationError || err instanceof SeedAdminError) {
      console.error(err.message);
    } else {
      console.error('Seeding failed:', err instanceof Error ? err.message : String(err));
    }
    process.exit(1);
  });
