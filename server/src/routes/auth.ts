import { Router } from 'express';
import bcrypt from 'bcryptjs';
import { rateLimit } from 'express-rate-limit';
import { loginSchema, registerSchema, usernameKey, type LoginInput, type RegisterInput } from '@ipl/shared';
import { env } from '../config/env';
import { HttpError } from '../lib/http-error';
import { logger } from '../lib/logger';
import { toUserDTO } from '../lib/serialize';
import { SESSION_COOKIE, clearSessionCookie, setSessionCookie, verifySession } from '../lib/session';
import type { AppDeps } from '../app';
import { currentUser, requireAuth, sessionUser } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { UserModel, type UserDoc } from '../models';

const BCRYPT_COST = 12;

/** Brute-force protection: 20 attempts per IP per 15 minutes across login/register. */
const createAuthLimiter = () =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: env.NODE_ENV === 'test' ? 1000 : 20,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (_req, res) => {
      res.status(429).json({ error: { code: 'RATE_LIMITED', message: 'Too many attempts. Try again in a few minutes.' } });
    },
  });

// Compared against when the username doesn't exist, so "no such user" and "wrong password"
// take the same time and can't be told apart (prevents username enumeration via timing).
let dummyHash: Promise<string> | undefined;
const getDummyHash = () => (dummyHash ??= bcrypt.hash('not-a-real-password', BCRYPT_COST));

async function verifyCredentials({ username, password }: LoginInput): Promise<UserDoc> {
  const user = await UserModel.findOne({ usernameKey: usernameKey(username) }).select('+passwordHash');
  const ok = await bcrypt.compare(password, user?.passwordHash ?? (await getDummyHash()));
  // One generic message for both cases: never reveal which part was wrong.
  if (!user || !ok) throw HttpError.unauthorized('Incorrect username or password', 'INVALID_CREDENTIALS');
  return user;
}

export function authRouter(deps: AppDeps = {}) {
  const router = Router();
  const authLimiter = createAuthLimiter();

  router.post('/register', authLimiter, validateBody(registerSchema), async (req, res) => {
    const { username, password } = req.body as RegisterInput;
    const passwordHash = await bcrypt.hash(password, BCRYPT_COST);

    let user: UserDoc;
    try {
      user = await UserModel.create({ username, passwordHash, role: 'user' });
    } catch (err) {
      // The unique index is the source of truth (race-safe, unlike a "check then insert").
      if ((err as { code?: number }).code === 11000) throw HttpError.conflict('That username is taken', 'USERNAME_TAKEN');
      throw err;
    }

    logger.info({ userId: user.id }, 'User registered');
    setSessionCookie(res, { sub: user.id, role: user.role });
    res.status(201).json({ user: toUserDTO(user) });
  });

  router.post('/login', authLimiter, validateBody(loginSchema), async (req, res) => {
    const user = await verifyCredentials(req.body as LoginInput);
    setSessionCookie(res, { sub: user.id, role: user.role });
    res.json({ user: toUserDTO(user) });
  });

  /** Separate entry point for the /admin login page: only admin accounts may sign in here. */
  router.post('/admin/login', authLimiter, validateBody(loginSchema), async (req, res) => {
    const user = await verifyCredentials(req.body as LoginInput);
    if (user.role !== 'admin') {
      // Same message as bad credentials: the admin page doesn't confirm that a regular account exists.
      throw HttpError.unauthorized('Incorrect username or password', 'INVALID_CREDENTIALS');
    }
    logger.info({ userId: user.id }, 'Admin signed in');
    setSessionCookie(res, { sub: user.id, role: user.role });
    res.json({ user: toUserDTO(user) });
  });

  router.post('/logout', (req, res) => {
    // Also close this user's open WebSockets, so no more pushes reach a logged-out browser.
    const claims = verifySession(req.cookies?.[SESSION_COOKIE]);
    if (claims) deps.hub?.disconnectUser(claims.sub);
    clearSessionCookie(res);
    res.status(204).end();
  });

  router.get('/me', requireAuth, (req, res) => {
    res.json({ user: toUserDTO(currentUser(req)) });
  });

  // For the app's start-up check: being logged out is a normal state, so answer 200 with
  // user: null rather than a 401 (which browsers log as an error on every visit to /login).
  router.get('/session', async (req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    const user = await sessionUser(req);
    res.json({ user: user ? toUserDTO(user) : null });
  });

  return router;
}
