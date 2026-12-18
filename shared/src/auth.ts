import { z } from 'zod';

/**
 * Auth contract shared by server (enforcement) and web (instant feedback).
 * Password policy follows NIST SP 800-63B: length over complexity, block known-weak passwords,
 * no forced composition rules.
 */

export const USERNAME_MIN = 3;
export const USERNAME_MAX = 20;
export const PASSWORD_MIN = 8;
/** bcrypt only uses the first 72 bytes; refuse longer input rather than silently truncating. */
export const PASSWORD_MAX_BYTES = 72;

/** A small blocklist of the most common passwords (top entries of public breach corpora). */
const COMMON_PASSWORDS = new Set([
  'password', 'password1', 'password12', 'password123', 'passw0rd', 'p@ssw0rd', 'p@ssword',
  '12345678', '123456789', '1234567890', '11111111', '00000000', '87654321', '12341234',
  'qwertyui', 'qwerty123', 'qwertyuiop', '1q2w3e4r', '1qaz2wsx', 'zaq12wsx', 'asdfghjk',
  'iloveyou', 'sunshine', 'princess', 'football', 'baseball', 'welcome1', 'welcome123',
  'admin123', 'administrator', 'letmein1', 'abc12345', 'abcd1234', 'changeme', 'trustno1',
  'superman', 'starwars', 'whatever', 'dragon12', 'monkey12', 'master12', 'login123',
  'cricket1', 'cricket123', 'ipl12345', 'india123', 'mumbai123', 'chennai123', 'virat18',
]);

export const usernameSchema = z
  .string()
  .trim()
  .min(USERNAME_MIN, `Username must be at least ${USERNAME_MIN} characters`)
  .max(USERNAME_MAX, `Username must be at most ${USERNAME_MAX} characters`)
  .regex(/^[A-Za-z0-9_]+$/, 'Use only letters, numbers and underscores');

/** Normalised key used for uniqueness and lookup ("Rahul" and "rahul" are the same account). */
export const usernameKey = (username: string) => username.trim().toLowerCase();

export interface PasswordCheck {
  id: 'length' | 'maxLength' | 'notCommon' | 'notUsername';
  label: string;
  ok: boolean;
}

/** Individual rule results, so the UI can show a live checklist. */
export function checkPassword(password: string, username = ''): PasswordCheck[] {
  const lower = password.toLowerCase();
  return [
    { id: 'length', label: `At least ${PASSWORD_MIN} characters`, ok: password.length >= PASSWORD_MIN },
    {
      id: 'maxLength',
      label: 'At most 72 characters',
      ok: new TextEncoder().encode(password).length <= PASSWORD_MAX_BYTES,
    },
    { id: 'notCommon', label: 'Not a commonly used password', ok: password.length > 0 && !COMMON_PASSWORDS.has(lower) },
    {
      id: 'notUsername',
      label: "Doesn't contain your username",
      ok: password.length > 0 && (username.trim().length < USERNAME_MIN || !lower.includes(usernameKey(username))),
    },
  ];
}

export const registerSchema = z
  .object({ username: usernameSchema, password: z.string() })
  .superRefine(({ username, password }, ctx) => {
    for (const rule of checkPassword(password, username)) {
      if (!rule.ok) ctx.addIssue({ code: 'custom', path: ['password'], message: rule.label });
    }
  });

/** Login deliberately does not re-apply the password policy: only "is it the right password?". */
export const loginSchema = z.object({
  username: z.string().trim().min(1, 'Username is required').max(USERNAME_MAX),
  password: z.string().min(1, 'Password is required').max(256),
});

export type RegisterInput = z.infer<typeof registerSchema>;
export type LoginInput = z.infer<typeof loginSchema>;

export type UserRole = 'user' | 'admin';

export interface UserDTO {
  id: string;
  username: string;
  role: UserRole;
  createdAt: string;
}

/** Uniform error body returned by every API endpoint. */
export interface ApiError {
  error: { code: string; message: string; fields?: Record<string, string[]> };
}
