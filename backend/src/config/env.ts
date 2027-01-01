import { z } from 'zod';

/** The placeholder shipped in .env.example. Refused so nobody runs with it by accident. */
const EXAMPLE_JWT_SECRET = 'replace-with-a-long-random-secret-of-at-least-32-chars';

const isValidTimeZone = (tz: string): boolean => {
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
};

const isOrigin = (value: string): boolean => {
  try {
    const url = new URL(value);
    return (url.protocol === 'http:' || url.protocol === 'https:') && url.origin === value;
  } catch {
    return false;
  }
};

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),

    MONGODB_URI: z
      .string()
      .regex(/^mongodb(\+srv)?:\/\/.+/, 'must be a mongodb:// or mongodb+srv:// connection string'),

    JWT_SECRET: z
      .string()
      .min(32, 'must be at least 32 characters')
      .refine((s) => s !== EXAMPLE_JWT_SECRET, 'must be changed from the .env.example placeholder'),
    JWT_EXPIRES_IN: z
      .string()
      .regex(/^\d+[smhd]$/, 'must look like 30m, 8h or 1d')
      .default('8h'),

    BCRYPT_COST: z.coerce.number().int().min(4).max(14).default(12),

    CORS_ORIGIN: z
      .string()
      .transform((s) =>
        s
          .split(',')
          .map((o) => o.trim())
          .filter((o) => o.length > 0),
      )
      .pipe(
        z
          .array(
            z
              .string()
              .refine(isOrigin, 'each entry must be an origin like https://app.example.com'),
          )
          .min(1, 'must list at least one origin'),
      ),

    APP_TIMEZONE: z
      .string()
      .refine(isValidTimeZone, 'must be a valid IANA timezone, e.g. Asia/Kolkata')
      .default('Asia/Kolkata'),

    MAX_SESSION_HOURS: z.coerce.number().int().min(1).max(72).default(16),

    LOGIN_RATE_LIMIT_MAX: z.coerce.number().int().min(1).default(5),
    LOGIN_RATE_LIMIT_WINDOW_MIN: z.coerce.number().int().min(1).default(15),

    // Number of reverse proxies in front of the API (e.g. 1 on Render). 0 = trust none (local default).
    // Without it, behind a proxy every client shares the proxy's IP, so the login limiter sees one client.
    TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  })
  .superRefine((env, ctx) => {
    if (env.NODE_ENV === 'production' && env.BCRYPT_COST < 10) {
      ctx.addIssue({
        code: 'custom',
        path: ['BCRYPT_COST'],
        message: 'must be at least 10 in production',
      });
    }
  });

export type AppConfig = Readonly<z.infer<typeof envSchema>>;

export class EnvValidationError extends Error {
  readonly issues: readonly string[];

  constructor(issues: readonly string[]) {
    super(`Invalid environment configuration:\n  - ${issues.join('\n  - ')}`);
    this.name = 'EnvValidationError';
    this.issues = issues;
  }
}

/**
 * Validates and types the given environment variables.
 * Error messages name the variable and the rule only, never the value, so secrets don't leak into logs.
 */
export function parseEnv(source: NodeJS.ProcessEnv): AppConfig {
  const result = envSchema.safeParse(source);
  if (!result.success) {
    const issues = result.error.issues.map((issue) => {
      const key = issue.path.join('.') || '(root)';
      return `${key}: ${issue.message}`;
    });
    throw new EnvValidationError(issues);
  }
  return Object.freeze(result.data);
}
