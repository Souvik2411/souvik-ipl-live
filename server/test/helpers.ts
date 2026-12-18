import request from 'supertest';
import bcrypt from 'bcryptjs';
import type { Express } from 'express';
import type { ServerMessage } from '@ipl/shared';
import { TeamModel, UserModel } from '../src/models';
import { SESSION_COOKIE } from '../src/lib/session';
import { TEAMS } from '../src/data/teams';
import type { Pusher } from '../src/realtime/team-change-engine';

export const PASSWORD = 'yellow-army-2025';

export async function seedTeams() {
  await TeamModel.insertMany(TEAMS);
  const teams = await TeamModel.find().lean();
  return Object.fromEntries(teams.map((t) => [t.short, t])) as Record<string, (typeof teams)[number]>;
}

function cookieFrom(res: request.Response): string {
  const cookies = ([] as string[]).concat(res.headers['set-cookie'] ?? []);
  const c = cookies.find((x) => x.startsWith(`${SESSION_COOKIE}=`));
  if (!c) throw new Error(`no session cookie (status ${res.status}: ${JSON.stringify(res.body)})`);
  return c.split(';')[0]!;
}

/** Registers a user and returns an agent-like helper carrying their session cookie. */
export async function signUp(app: Express, username: string) {
  const res = await request(app).post('/api/auth/register').send({ username, password: PASSWORD });
  return { id: res.body.user.id as string, cookie: cookieFrom(res) };
}

export async function signInAdmin(app: Express) {
  await UserModel.create({ username: 'boss', passwordHash: await bcrypt.hash(PASSWORD, 4), role: 'admin' });
  const res = await request(app).post('/api/auth/admin/login').send({ username: 'boss', password: PASSWORD });
  return { id: res.body.user.id as string, cookie: cookieFrom(res) };
}

/** Records every message the engine would push over WebSockets. */
export class FakePusher implements Pusher {
  readonly toUser: { userId: string; message: ServerMessage }[] = [];
  readonly broadcasts: ServerMessage[] = [];
  sendToUser(userId: string, message: ServerMessage) {
    this.toUser.push({ userId, message });
  }
  broadcast(message: ServerMessage) {
    this.broadcasts.push(message);
  }
  notificationsFor(userId: string) {
    return this.toUser.filter((m) => m.userId === userId && m.message.type === 'notification');
  }
}

/** Polls until the assertion stops throwing (change streams are asynchronous). */
export async function eventually(assertion: () => unknown | Promise<unknown>, timeoutMs = 8000) {
  const start = Date.now();
  for (;;) {
    try {
      return await assertion();
    } catch (err) {
      if (Date.now() - start > timeoutMs) throw err;
      await new Promise((r) => setTimeout(r, 50));
    }
  }
}

/** Gives the stream time to deliver anything it was going to, for "nothing happened" assertions. */
export const settle = (ms = 600) => new Promise((r) => setTimeout(r, ms));
