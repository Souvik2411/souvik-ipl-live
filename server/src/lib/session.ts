import jwt from 'jsonwebtoken';
import type { CookieOptions, Response } from 'express';
import type { UserRole } from '@ipl/shared';
import { env, isProd } from '../config/env';

export const SESSION_COOKIE = 'ipl_session';
const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
const ALGORITHM = 'HS256' as const;

export interface SessionClaims {
  sub: string; // user id
  role: UserRole;
}

const cookieOptions: CookieOptions = {
  httpOnly: true, // not readable from JavaScript, so an XSS bug cannot steal the session
  secure: isProd, // HTTPS only in production
  sameSite: 'strict', // never sent on cross-site requests: blocks CSRF
  path: '/',
};

export function signSession(claims: SessionClaims): string {
  return jwt.sign({ role: claims.role }, env.JWT_SECRET, {
    algorithm: ALGORITHM,
    subject: claims.sub,
    expiresIn: SESSION_TTL_SECONDS,
  });
}

/** Returns the claims, or null for a missing/expired/tampered token. */
export function verifySession(token: string | undefined): SessionClaims | null {
  if (!token) return null;
  try {
    // Pin the algorithm: rejects "alg: none" and algorithm-confusion attacks.
    const payload = jwt.verify(token, env.JWT_SECRET, { algorithms: [ALGORITHM] });
    if (typeof payload === 'string' || !payload.sub) return null;
    const role = payload.role === 'admin' ? 'admin' : 'user';
    return { sub: payload.sub, role };
  } catch {
    return null;
  }
}

export function setSessionCookie(res: Response, claims: SessionClaims) {
  res.cookie(SESSION_COOKIE, signSession(claims), { ...cookieOptions, maxAge: SESSION_TTL_SECONDS * 1000 });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE, cookieOptions);
}

/** Minimal cookie-header parser for the WebSocket upgrade request (no Express there). */
export function readCookie(header: string | undefined, name: string): string | undefined {
  if (!header) return undefined;
  for (const part of header.split(';')) {
    const [key, ...rest] = part.trim().split('=');
    if (key === name) return decodeURIComponent(rest.join('='));
  }
  return undefined;
}
