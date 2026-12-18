import type { NextFunction, Request, Response } from 'express';
import { HttpError } from '../lib/http-error';
import { SESSION_COOKIE, verifySession } from '../lib/session';
import { UserModel, type UserDoc } from '../models';

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Express {
    interface Request {
      user?: UserDoc;
    }
  }
}

/**
 * Verifies the session cookie AND re-loads the user, so a deleted account or a changed role
 * takes effect immediately instead of when the 7-day token expires.
 */
export async function requireAuth(req: Request, _res: Response, next: NextFunction) {
  const user = await sessionUser(req);
  if (!user) throw HttpError.unauthorized();
  req.user = user;
  next();
}

/** The logged-in user for this request, or null. Same checks as requireAuth. */
export async function sessionUser(req: Request): Promise<UserDoc | null> {
  const claims = verifySession(req.cookies?.[SESSION_COOKIE]);
  if (!claims) return null;
  return UserModel.findById(claims.sub);
}

export function requireAdmin(req: Request, _res: Response, next: NextFunction) {
  if (req.user?.role !== 'admin') throw HttpError.forbidden('Admins only');
  next();
}

/** For handlers behind requireAuth: the user is guaranteed to be present. */
export function currentUser(req: Request): UserDoc {
  if (!req.user) throw HttpError.unauthorized();
  return req.user;
}
