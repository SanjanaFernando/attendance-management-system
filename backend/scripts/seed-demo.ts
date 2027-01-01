/**
 * Adds sample employees and attendance sessions (T27). For demos and manual testing only.
 * Usage: npm run seed:demo -w backend   (needs SEED_DEMO_PASSWORD in backend/.env)
 * Safe to run repeatedly. Refuses to run with NODE_ENV=production. Never prints the password.
 */
import { EnvValidationError, parseEnv } from '../src/config/env.js';
import { connectDatabase, disconnectDatabase } from '../src/db/connect.js';
import { ensureIndexes } from '../src/db/models.js';
import { clock } from '../src/lib/clock.js';
import {
  DEMO_EMAIL_DOMAIN,
  parseSeedDemoInput,
  seedDemo,
  SeedDemoError,
} from '../src/modules/demo/seed-demo.js';

async function main(): Promise<number> {
  const config = parseEnv(process.env);
  const input = parseSeedDemoInput(process.env);
  if (config.NODE_ENV === 'production') {
    // Checked again inside seedDemo(); here it stops the script before it connects anywhere.
    throw new SeedDemoError('Refusing to add demo data while NODE_ENV=production.');
  }

  await connectDatabase(config.MONGODB_URI, { autoIndex: false });
  try {
    await ensureIndexes();
    const result = await seedDemo(input, {
      bcryptCost: config.BCRYPT_COST,
      timeZone: config.APP_TIMEZONE,
      nodeEnv: config.NODE_ENV,
      now: clock.now(),
    });

    console.log(
      `Demo users: ${result.usersCreated} created, ${result.usersExisting} already existed.`,
    );
    console.log(
      `Demo sessions: ${result.sessionsCreated} created` +
        (result.usersWithExistingSessions > 0
          ? ` (${result.usersWithExistingSessions} users already had sessions and were skipped).`
          : '.'),
    );
    if (result.usersCreated > 0) {
      console.log(`Log in as any *@${DEMO_EMAIL_DOMAIN} user with SEED_DEMO_PASSWORD.`);
    }
    return 0;
  } finally {
    await disconnectDatabase();
  }
}

main()
  .then((code) => process.exit(code))
  .catch((err: unknown) => {
    if (err instanceof EnvValidationError || err instanceof SeedDemoError) {
      console.error(err.message);
    } else {
      console.error('Demo seeding failed:', err instanceof Error ? err.message : String(err));
    }
    process.exit(1);
  });
