import { beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { Types } from 'mongoose';
import { createApp } from '../src/app';
import { NotificationModel, TeamModel } from '../src/models';
import { seedTeams, signInAdmin, signUp } from './helpers';

const app = createApp();
let teams: Awaited<ReturnType<typeof seedTeams>>;

beforeEach(async () => {
  teams = await seedTeams();
});

const id = (short: string) => String(teams[short]!._id);

describe('teams', () => {
  it('lists all 10 teams in canonical order (auth required)', async () => {
    expect((await request(app).get('/api/teams')).status).toBe(401);
    const { cookie } = await signUp(app, 'Rahul');
    const res = await request(app).get('/api/teams').set('Cookie', cookie);
    expect(res.body.teams.map((t: { short: string }) => t.short)).toEqual([
      'CSK', 'MI', 'RCB', 'KKR', 'SRH', 'RR', 'DC', 'PBKS', 'GT', 'LSG',
    ]);
  });
});

describe('subscriptions', () => {
  it('follow (default everything) → change filter → list', async () => {
    const { cookie } = await signUp(app, 'Rahul');

    const followed = await request(app).put(`/api/subscriptions/${id('RCB')}`).set('Cookie', cookie).send({});
    expect(followed.body.subscription).toMatchObject({ teamShort: 'RCB', fields: [] });

    // Duplicates removed and canonical order applied.
    const filtered = await request(app)
      .put(`/api/subscriptions/${id('RCB')}`)
      .set('Cookie', cookie)
      .send({ fields: ['points', 'captain', 'points'] });
    expect(filtered.body.subscription.fields).toEqual(['captain', 'points']);

    const list = await request(app).get('/api/subscriptions').set('Cookie', cookie);
    expect(list.body.subscriptions).toHaveLength(1);
  });

  it('rejects unknown fields and bad team ids', async () => {
    const { cookie } = await signUp(app, 'Rahul');
    const badField = await request(app).put(`/api/subscriptions/${id('MI')}`).set('Cookie', cookie).send({ fields: ['salary'] });
    expect(badField.status).toBe(400);
    const badId = await request(app).put('/api/subscriptions/not-an-id').set('Cookie', cookie).send({});
    expect(badId.status).toBe(400);
    const missing = await request(app).put(`/api/subscriptions/${new Types.ObjectId()}`).set('Cookie', cookie).send({});
    expect(missing.status).toBe(404);
  });

  it('unfollow lets the user keep or remove past notifications', async () => {
    const user = await signUp(app, 'Rahul');
    for (const short of ['RCB', 'SRH']) {
      await request(app).put(`/api/subscriptions/${id(short)}`).set('Cookie', user.cookie).send({});
      await NotificationModel.create({
        userId: user.id, teamId: id(short), teamShort: short, teamName: short,
        changes: [{ field: 'wins', value: 1 }], eventId: `e-${short}`,
      });
    }

    const keep = await request(app).delete(`/api/subscriptions/${id('RCB')}`).set('Cookie', user.cookie);
    expect(keep.body.removedNotifications).toBe(0);
    const remove = await request(app)
      .delete(`/api/subscriptions/${id('SRH')}?removeNotifications=true`)
      .set('Cookie', user.cookie);
    expect(remove.body.removedNotifications).toBe(1);

    expect(await NotificationModel.countDocuments({ userId: user.id })).toBe(1);
    const again = await request(app).delete(`/api/subscriptions/${id('RCB')}`).set('Cookie', user.cookie);
    expect(again.status).toBe(404);
  });
});

describe('notifications read state', () => {
  async function withNotifications(username: string, count: number) {
    const user = await signUp(app, username);
    for (let i = 0; i < count; i++) {
      await NotificationModel.create({
        userId: user.id, teamId: id('CSK'), teamShort: 'CSK', teamName: 'Chennai Super Kings',
        changes: [{ field: 'wins', value: i }], eventId: `evt-${username}-${i}`,
      });
    }
    return user;
  }

  it('unread by default; mark one; mark all', async () => {
    const user = await withNotifications('Rahul', 3);
    const list = await request(app).get('/api/notifications').set('Cookie', user.cookie);
    expect(list.body.unreadCount).toBe(3);
    expect(list.body.items.every((n: { read: boolean }) => !n.read)).toBe(true);

    const one = await request(app).post(`/api/notifications/${list.body.items[0].id}/read`).set('Cookie', user.cookie);
    expect(one.body.unreadCount).toBe(2);

    const all = await request(app).post('/api/notifications/read-all').set('Cookie', user.cookie);
    expect(all.body).toEqual({ updated: 2, unreadCount: 0 });
  });

  it("a user can never read or modify someone else's notification", async () => {
    const owner = await withNotifications('Owner', 1);
    const intruder = await signUp(app, 'Intruder');
    const [n] = await NotificationModel.find({ userId: owner.id }).lean();

    const res = await request(app).post(`/api/notifications/${n!._id}/read`).set('Cookie', intruder.cookie);
    expect(res.status).toBe(404);
    expect((await request(app).get('/api/notifications').set('Cookie', intruder.cookie)).body.items).toHaveLength(0);
    expect((await NotificationModel.findById(n!._id))!.read).toBe(false);
  });

  it('paginates newest-first with a cursor', async () => {
    const user = await withNotifications('Pager', 5);
    const first = await request(app).get('/api/notifications?limit=3').set('Cookie', user.cookie);
    expect(first.body.items).toHaveLength(3);
    expect(first.body.nextCursor).toBeTruthy();
    const second = await request(app)
      .get(`/api/notifications?limit=3&before=${encodeURIComponent(first.body.nextCursor)}`)
      .set('Cookie', user.cookie);
    expect(second.body.items.length).toBeGreaterThan(0);
    expect(second.body.nextCursor).toBeNull();
  });
});

describe('admin', () => {
  it('only admins can use admin endpoints', async () => {
    const { cookie } = await signUp(app, 'Rahul');
    expect((await request(app).get('/api/admin/teams').set('Cookie', cookie)).status).toBe(403);
    expect((await request(app).patch(`/api/admin/teams/${id('MI')}`).set('Cookie', cookie).send({ wins: 1 })).status).toBe(403);
  });

  it('updates several fields in one write and reports only real changes', async () => {
    const admin = await signInAdmin(app);
    const res = await request(app)
      .patch(`/api/admin/teams/${id('MI')}`)
      .set('Cookie', admin.cookie)
      .send({ captain: 'Rohit Sharma', wins: 9, titles: teams.MI!.titles });
    expect(res.status).toBe(200);
    expect(res.body.changed).toEqual(['captain', 'wins']);
    expect(await TeamModel.findById(id('MI')).lean()).toMatchObject({ captain: 'Rohit Sharma', wins: 9 });
  });

  it('rejects unknown or protected fields (no mass assignment) and invalid values', async () => {
    const admin = await signInAdmin(app);
    const patch = (body: object) => request(app).patch(`/api/admin/teams/${id('MI')}`).set('Cookie', admin.cookie).send(body);
    expect((await patch({ name: 'Hacked' })).status).toBe(400);
    expect((await patch({ wins: -1 })).status).toBe(400);
    expect((await patch({ wins: 2.5 })).status).toBe(400);
    expect((await patch({})).status).toBe(400);
  });

  it('shows follower counts', async () => {
    const admin = await signInAdmin(app);
    const fan = await signUp(app, 'Rahul');
    await request(app).put(`/api/subscriptions/${id('GT')}`).set('Cookie', fan.cookie).send({});
    const res = await request(app).get('/api/admin/teams').set('Cookie', admin.cookie);
    expect(res.body.teams.find((t: { short: string }) => t.short === 'GT').followerCount).toBe(1);
  });
});
