import { describe, expect, it } from 'vitest';
import request from 'supertest';
import bcrypt from 'bcryptjs';
import { createApp } from '../src/app';
import { UserModel } from '../src/models';
import { SESSION_COOKIE } from '../src/lib/session';

const app = createApp();
const GOOD_PASSWORD = 'yellow-army-2025';

function sessionCookie(res: request.Response): string {
  const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
  const cookie = cookies.find((c) => c.startsWith(`${SESSION_COOKIE}=`));
  if (!cookie) throw new Error('no session cookie set');
  return cookie;
}

const register = (username: string, password = GOOD_PASSWORD) =>
  request(app).post('/api/auth/register').send({ username, password });

describe('POST /api/auth/register', () => {
  it('creates the user, keeps the display casing and sets a hardened session cookie', async () => {
    const res = await register('Rahul');

    expect(res.status).toBe(201);
    expect(res.body.user).toMatchObject({ username: 'Rahul', role: 'user' });
    expect(res.body.user).not.toHaveProperty('passwordHash');

    const cookie = sessionCookie(res);
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Strict/i);

    const stored = await UserModel.findOne({ usernameKey: 'rahul' }).select('+passwordHash');
    expect(stored?.passwordHash).not.toBe(GOOD_PASSWORD);
    expect(await bcrypt.compare(GOOD_PASSWORD, stored!.passwordHash)).toBe(true);
  });

  it('treats usernames case-insensitively for uniqueness', async () => {
    await register('Rahul');
    const res = await register('RAHUL');
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('USERNAME_TAKEN');
  });

  it.each([
    ['too short', 'abc12'],
    ['common password', 'password123'],
    ['contains the username', 'rahul-rocks-99'],
  ])('rejects a weak password (%s) with field-level errors', async (_case, password) => {
    const res = await register('Rahul', password);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('VALIDATION');
    expect(res.body.error.fields.password.length).toBeGreaterThan(0);
  });

  it('rejects an invalid username', async () => {
    const res = await register('no spaces allowed');
    expect(res.status).toBe(400);
    expect(res.body.error.fields).toHaveProperty('username');
  });

  it('never lets a client register as admin', async () => {
    const res = await request(app)
      .post('/api/auth/register')
      .send({ username: 'sneaky', password: GOOD_PASSWORD, role: 'admin' });
    expect(res.status).toBe(201);
    expect(res.body.user.role).toBe('user');
  });
});

describe('POST /api/auth/login', () => {
  it('logs in with any casing of the username', async () => {
    await register('Rahul');
    const res = await request(app).post('/api/auth/login').send({ username: 'rAhUl', password: GOOD_PASSWORD });
    expect(res.status).toBe(200);
    expect(res.body.user.username).toBe('Rahul');
    sessionCookie(res);
  });

  it('returns the same generic error for a wrong password and an unknown user', async () => {
    await register('Rahul');
    const wrongPassword = await request(app).post('/api/auth/login').send({ username: 'Rahul', password: 'nope-nope-nope' });
    const unknownUser = await request(app).post('/api/auth/login').send({ username: 'ghost', password: GOOD_PASSWORD });

    expect(wrongPassword.status).toBe(401);
    expect(unknownUser.status).toBe(401);
    expect(wrongPassword.body).toEqual(unknownUser.body);
  });
});

describe('POST /api/auth/admin/login', () => {
  it('lets admins in and keeps regular users out with a generic error', async () => {
    const passwordHash = await bcrypt.hash(GOOD_PASSWORD, 4);
    await UserModel.create({ username: 'boss', passwordHash, role: 'admin' });
    await register('Rahul');

    const admin = await request(app).post('/api/auth/admin/login').send({ username: 'boss', password: GOOD_PASSWORD });
    expect(admin.status).toBe(200);
    expect(admin.body.user.role).toBe('admin');

    const user = await request(app).post('/api/auth/admin/login').send({ username: 'Rahul', password: GOOD_PASSWORD });
    expect(user.status).toBe(401);
    expect(user.body.error.code).toBe('INVALID_CREDENTIALS');
  });
});

describe('session', () => {
  it('GET /me requires a valid session; GET /session reports it without an error', async () => {
    expect((await request(app).get('/api/auth/me')).status).toBe(401);
    // The start-up session check says "logged out" without an error status.
    const anon = await request(app).get('/api/auth/session');
    expect(anon.status).toBe(200);
    expect(anon.body).toEqual({ user: null });

    const cookie = sessionCookie(await register('Rahul'));
    const me = await request(app).get('/api/auth/me').set('Cookie', cookie);
    expect(me.status).toBe(200);
    expect(me.body.user.username).toBe('Rahul');
    expect((await request(app).get('/api/auth/session').set('Cookie', cookie)).body.user.username).toBe('Rahul');
  });

  it('rejects a tampered token', async () => {
    const cookie = sessionCookie(await register('Rahul'));
    const [nameValue] = cookie.split(';');
    const tampered = `${nameValue!.slice(0, -3)}xyz`;
    expect((await request(app).get('/api/auth/me').set('Cookie', tampered)).status).toBe(401);
  });

  it('rejects the session of a deleted user immediately', async () => {
    const cookie = sessionCookie(await register('Rahul'));
    await UserModel.deleteMany({});
    expect((await request(app).get('/api/auth/me').set('Cookie', cookie)).status).toBe(401);
  });

  it('logout clears the cookie', async () => {
    const res = await request(app).post('/api/auth/logout');
    expect(res.status).toBe(204);
    expect(sessionCookie(res)).toMatch(/Expires=Thu, 01 Jan 1970/);
  });
});

describe('error handling', () => {
  it('returns a clean 400 for malformed JSON', async () => {
    const res = await request(app).post('/api/auth/login').set('Content-Type', 'application/json').send('{bad');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('BAD_JSON');
  });

  it('returns 404 JSON for unknown API routes', async () => {
    const res = await request(app).get('/api/nope');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('NOT_FOUND');
  });
});
