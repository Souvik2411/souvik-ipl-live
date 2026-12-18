import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApp } from '../src/app';
import { NotificationModel, StreamCheckpointModel, TeamModel } from '../src/models';
import {
  changesForSubscriber,
  diffValues,
  processTeamChange,
  startTeamWatcher,
  type TeamWatcher,
} from '../src/realtime/team-change-engine';
import type { WatcherHandle } from '../src/realtime/change-stream';
import { startNotificationRelay } from '../src/realtime/notification-relay';
import { FakePusher, eventually, seedTeams, settle, signUp } from './helpers';

describe('pure helpers', () => {
  it('diffValues reports only fields that actually changed, in canonical order', () => {
    expect(diffValues({ points: 20, wins: 10, captain: 'X' }, { points: 19, wins: 10, captain: 'X' })).toEqual([
      { field: 'points', value: 20, from: 19 },
    ]);
    // No snapshot yet: nothing to compare against, so no `from`.
    expect(diffValues({ wins: 3 }, undefined)).toEqual([{ field: 'wins', value: 3 }]);
  });

  it('changesForSubscriber: empty filter = everything, otherwise only followed fields', () => {
    const changes = [
      { field: 'captain' as const, value: 'A' },
      { field: 'wins' as const, value: 3 },
    ];
    expect(changesForSubscriber(changes, [])).toEqual(changes);
    expect(changesForSubscriber(changes, ['wins'])).toEqual([{ field: 'wins', value: 3 }]);
    expect(changesForSubscriber(changes, ['titles'])).toEqual([]);
  });
});

describe('team change engine (real change streams on an in-memory replica set)', () => {
  const app = createApp();
  let pusher: FakePusher;
  let watcher: TeamWatcher;
  let relay: WatcherHandle;
  let teams: Awaited<ReturnType<typeof seedTeams>>;

  beforeEach(async () => {
    teams = await seedTeams();
    pusher = new FakePusher();
    relay = startNotificationRelay(pusher);
    watcher = startTeamWatcher(pusher);
    await Promise.all([relay.ready, watcher.ready]);
  });

  afterEach(async () => {
    await Promise.all([watcher.stop(), relay.stop()]);
  });

  const follow = (cookie: string, short: string, fields: string[] = []) =>
    request(app).put(`/api/subscriptions/${teams[short]!._id}`).set('Cookie', cookie).send({ fields });

  it('one multi-field update produces ONE grouped notification per subscriber', async () => {
    const rahul = await signUp(app, 'Rahul');
    await follow(rahul.cookie, 'RCB');

    await TeamModel.collection.updateOne({ short: 'RCB' }, { $set: { wins: 10, losses: 5, points: 20 } });

    await eventually(async () => {
      const list = await NotificationModel.find({ userId: rahul.id }).lean();
      expect(list).toHaveLength(1);
      expect(list[0]!.changes).toEqual([
        { field: 'wins', value: 10, from: teams.RCB!.wins },
        { field: 'losses', value: 5, from: teams.RCB!.losses },
        { field: 'points', value: 20, from: teams.RCB!.points },
      ]);
      expect(list[0]!.read).toBe(false);
      // Friendly wording is written once, at creation, and stored with the notification.
      expect(list[0]!.headline).toMatch(/RCB/);
      expect(list[0]!.message).toBeTruthy();
    });
    expect(pusher.notificationsFor(rahul.id)).toHaveLength(1);
  });

  it('field-level subscription: changes to other fields do NOT notify', async () => {
    const captainOnly = await signUp(app, 'CaptainFan');
    const everything = await signUp(app, 'SuperFan');
    await follow(captainOnly.cookie, 'CSK', ['captain']);
    await follow(everything.cookie, 'CSK');

    await TeamModel.collection.updateOne({ short: 'CSK' }, { $set: { titles: 6 } });
    await eventually(async () => expect(await NotificationModel.countDocuments({ userId: everything.id })).toBe(1));
    await settle();
    expect(await NotificationModel.countDocuments({ userId: captainOnly.id })).toBe(0);

    // Mixed update: the captain-only fan sees just the captain part of it.
    await TeamModel.collection.updateOne({ short: 'CSK' }, { $set: { captain: 'MS Dhoni', wins: 5 } });
    await eventually(async () => {
      const [n] = await NotificationModel.find({ userId: captainOnly.id }).lean();
      expect(n?.changes).toEqual([{ field: 'captain', value: 'MS Dhoni', from: teams.CSK!.captain }]);
      expect(n?.headline).toMatch(/captain|skipper|lead/i);
    });
  });

  it('direct full-document replace (how Compass saves edits) is diffed to the exact changed fields', async () => {
    const fan = await signUp(app, 'MiFan');
    await follow(fan.cookie, 'MI');

    const { _id, ...doc } = teams.MI!;
    await TeamModel.collection.replaceOne({ _id }, { ...doc, headCoach: 'Shane Bond' });

    await eventually(async () => {
      const [n] = await NotificationModel.find({ userId: fan.id }).lean();
      expect(n?.changes).toEqual([{ field: 'headCoach', value: 'Shane Bond', from: teams.MI!.headCoach }]);
    });
  });

  it('non-followers and no-op writes get nothing; every client gets the live team refresh', async () => {
    const other = await signUp(app, 'Bystander');
    await follow(other.cookie, 'GT');

    await TeamModel.collection.updateOne({ short: 'KKR' }, { $set: { titles: 4 } });
    await TeamModel.collection.updateOne({ short: 'GT' }, { $set: { wins: teams.GT!.wins } }); // same value
    await eventually(() =>
      expect(pusher.broadcasts.some((m) => m.type === 'team' && m.team.short === 'KKR' && m.team.titles === 4)).toBe(true),
    );
    await settle();
    expect(await NotificationModel.countDocuments({ userId: other.id })).toBe(0);
  });

  it('stores notifications for offline users (no socket needed) so they appear on next login', async () => {
    const offline = await signUp(app, 'AwayUser');
    await follow(offline.cookie, 'SRH');
    await TeamModel.collection.updateOne({ short: 'SRH' }, { $set: { captain: 'Travis Head' } });

    await eventually(async () => {
      const res = await request(app).get('/api/notifications').set('Cookie', offline.cookie);
      expect(res.body.unreadCount).toBe(1);
      expect(res.body.items[0].changes).toEqual([{ field: 'captain', value: 'Travis Head', from: teams.SRH!.captain }]);
    });
  });

  it('resumes after a restart: changes made while the server was down still notify', async () => {
    const fan = await signUp(app, 'LoyalFan');
    await follow(fan.cookie, 'RR');

    await TeamModel.collection.updateOne({ short: 'RR' }, { $set: { wins: 5 } });
    await eventually(async () => expect(await StreamCheckpointModel.exists({ _id: 'teams' })).toBeTruthy());
    await eventually(async () => expect(await NotificationModel.countDocuments({ userId: fan.id })).toBe(1));

    await watcher.stop(); // "server down"
    await TeamModel.collection.updateOne({ short: 'RR' }, { $set: { captain: 'Riyan Parag' } });

    watcher = startTeamWatcher(pusher); // "server back up"
    await watcher.ready;
    await eventually(async () => {
      const latest = await NotificationModel.findOne({ userId: fan.id }).sort({ createdAt: -1 }).lean();
      expect(latest?.changes).toEqual([{ field: 'captain', value: 'Riyan Parag', from: teams.RR!.captain }]);
    });
  });

  it('is idempotent: replaying the same event never creates duplicate notifications', async () => {
    await watcher.stop();
    const fan = await signUp(app, 'ReplayFan');
    await follow(fan.cookie, 'DC');

    const event = {
      _id: { _data: 'replayed-event-1' },
      operationType: 'update',
      documentKey: { _id: teams.DC!._id },
      updateDescription: { updatedFields: { captain: 'KL Rahul' }, removedFields: [] },
      fullDocument: { ...teams.DC, captain: 'KL Rahul' },
    } as never;

    await processTeamChange(event, pusher);
    // Simulate a crash before the snapshot was saved, then the same event delivered again.
    await (await import('../src/models')).TeamSnapshotModel.deleteMany({});
    await processTeamChange(event, pusher);

    expect(await NotificationModel.countDocuments({ userId: fan.id })).toBe(1);
    await eventually(() => expect(pusher.notificationsFor(fan.id)).toHaveLength(1));
    await settle();
    expect(pusher.notificationsFor(fan.id)).toHaveLength(1); // pushed once, not once per replay
  });

  it('two server instances sharing a database: the user is notified live whichever one saves it', async () => {
    // Instance A has the user's socket; instance B (no sockets for this user) also runs the engine.
    const instanceB = new FakePusher();
    const watcherB = startTeamWatcher(instanceB);
    const relayB = startNotificationRelay(instanceB);
    await Promise.all([watcherB.ready, relayB.ready]);
    try {
      const fan = await signUp(app, 'ScaledFan');
      await follow(fan.cookie, 'GT');
      await TeamModel.collection.updateOne({ short: 'GT' }, { $set: { captain: 'Rashid Khan' } });

      await eventually(() => expect(pusher.notificationsFor(fan.id)).toHaveLength(1));
      await settle();
      expect(await NotificationModel.countDocuments({ userId: fan.id })).toBe(1); // saved once
      expect(pusher.notificationsFor(fan.id)).toHaveLength(1); // delivered once on A
    } finally {
      await Promise.all([watcherB.stop(), relayB.stop()]);
    }
  });
});
