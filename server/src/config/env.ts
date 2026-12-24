import { z } from 'zod';

// Load server/.env when present (Node's built-in loader; no dotenv dependency).
// In production the platform injects real environment variables instead.
try {
  if (process.env.NODE_ENV !== 'test') process.loadEnvFile();
} catch {
  /* no .env file: rely on the process environment */
}

const EnvSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(4000),
  MONGODB_URI: z
    .string()
    .regex(/^mongodb(\+srv)?:\/\//, 'MONGODB_URI must be a mongodb:// or mongodb+srv:// URL'),
  MONGODB_DB: z.string().min(1).default('ipl_live'),
  JWT_SECRET: z.string().min(32, 'JWT_SECRET must be at least 32 characters'),
  CLIENT_ORIGIN: z.url().default('http://localhost:5173'),
  ADMIN_USERNAME: z.string().min(3).default('admin'),
  ADMIN_PASSWORD: z.string().min(12).optional(),
  /** Run the match simulator inside the server (default). Set to "off" to drive scores from `npm run simulate`. */
  SIMULATOR: z.enum(['on', 'off']).default('on'),
  /** Live score source. Defaults to live BBL when a Sportmonks token is set, otherwise the simulator. */
  SCORE_SOURCE: z.enum(['simulator', 'bbl']).optional(),
  SPORTMONKS_API_TOKEN: z.string().trim().optional(),
  /** Sportmonks league id of the Big Bash League. */
  BBL_LEAGUE_ID: z.coerce.number().int().positive().default(5),
  /** Seconds between live polls (the free plan allows 180 calls an hour per endpoint). */
  BBL_POLL_SECONDS: z.coerce.number().int().min(10).max(300).default(25),
})
  .transform((e) => ({
    ...e,
    SPORTMONKS_API_TOKEN: e.SPORTMONKS_API_TOKEN || undefined,
    SCORE_SOURCE: e.SCORE_SOURCE ?? (e.SPORTMONKS_API_TOKEN ? 'bbl' : 'simulator'),
  }))
  .refine((e) => e.SCORE_SOURCE !== 'bbl' || e.SPORTMONKS_API_TOKEN, {
    message: 'SCORE_SOURCE=bbl needs SPORTMONKS_API_TOKEN',
    path: ['SPORTMONKS_API_TOKEN'],
  });

const parsed = EnvSchema.safeParse(process.env);

if (!parsed.success) {
  // Fail fast at boot: never start with a half-configured server.
  // Print only the names of the bad variables, never their values.
  const problems = parsed.error.issues.map((i) => `  - ${i.path.join('.')}: ${i.message}`).join('\n');
  console.error(`Invalid environment configuration:\n${problems}`);
  process.exit(1);
}

export const env = parsed.data;
export const isProd = env.NODE_ENV === 'production';
