import type { Types } from 'mongoose';
import type { ChangeStreamDocument, Document } from 'mongodb';
import {
  notificationCopy,
  NOTIFIABLE_FIELDS,
  type FieldChange,
  type NotifiableField,
  type ServerMessage,
} from '@ipl/shared';
import { logger } from '../lib/logger';
import { toNotificationDTO, toTeamDTO } from '../lib/serialize';
import { NotificationModel, SubscriptionModel, TeamModel, TeamSnapshotModel } from '../models';
import { watchCollection, type WatcherHandle } from './change-stream';

/** What the engine needs from the WebSocket layer (keeps the engine testable without sockets). */
export interface Pusher {
  sendToUser(userId: string, message: ServerMessage): void;
  broadcast(message: ServerMessage): void;
}

type TeamValues = Partial<Record<NotifiableField, string | number>>;
type TeamChangeEvent = ChangeStreamDocument<Document>;

// ---------------------------------------------------------------------------------------------
// Pure helpers (unit-testable)
// ---------------------------------------------------------------------------------------------

export function pickNotifiable(doc: Record<string, unknown> | undefined): TeamValues {
  const out: TeamValues = {};
  if (!doc) return out;
  for (const field of NOTIFIABLE_FIELDS) {
    const value = doc[field];
    if (typeof value === 'string' || typeof value === 'number') out[field] = value;
  }
  return out;
}

/** Fields whose value differs from the last-known snapshot, in canonical order, with their old value. */
export function diffValues(next: TeamValues, previous: TeamValues | undefined): FieldChange[] {
  return NOTIFIABLE_FIELDS.filter((f) => f in next && (!previous || previous[f] !== next[f])).map((field) => {
    const from = previous?.[field];
    return from === undefined ? { field, value: next[field]! } : { field, value: next[field]!, from };
  });
}

/** Field-level subscriptions: empty list = everything. */
export function changesForSubscriber(changes: FieldChange[], followedFields: readonly string[]): FieldChange[] {
  return followedFields.length === 0 ? changes : changes.filter((c) => followedFields.includes(c.field));
}

// ---------------------------------------------------------------------------------------------
// Event processing
// ---------------------------------------------------------------------------------------------

/**
 * Turns ONE change event into at most ONE notification per eligible subscriber.
 * A multi-field update is a single event, so its changes are naturally grouped.
 *
 * Idempotent: replaying the same event (e.g. resuming after a crash) creates no duplicates,
 * thanks to the unique {userId, eventId} index and upsert-on-insert writes.
 */
export async function processTeamChange(event: TeamChangeEvent, pusher: Pusher): Promise<void> {
  if (event.operationType !== 'update' && event.operationType !== 'replace') return;

  const teamId = event.documentKey._id as Types.ObjectId;
  const eventId = (event._id as { _data: string })._data;

  // updatedFields holds the exact values written by this update; a replace carries the whole document.
  const nextValues =
    event.operationType === 'update'
      ? pickNotifiable(event.updateDescription.updatedFields as Record<string, unknown>)
      : pickNotifiable(event.fullDocument);

  const snapshot = await TeamSnapshotModel.findById(teamId).lean();
  const previous = snapshot?.values as TeamValues | undefined;

  // A replace with no snapshot can't be diffed: record a baseline instead of guessing.
  const changes = event.operationType === 'replace' && !previous ? [] : diffValues(nextValues, previous);

  // Live-refresh every open dashboard with the team's current data (public info, all users).
  const team = event.fullDocument ?? (await TeamModel.findById(teamId).lean());
  if (team) pusher.broadcast({ type: 'team', team: toTeamDTO(team as Parameters<typeof toTeamDTO>[0]) });

  if (changes.length > 0 && team) {
    await fanOut({ teamId, eventId, changes, teamShort: team.short as string, teamName: team.name as string, pusher });
  }

  await TeamSnapshotModel.updateOne(
    { _id: teamId },
    { $set: { values: { ...previous, ...nextValues } } },
    { upsert: true },
  );

  if (changes.length > 0) {
    logger.info({ team: team?.short, fields: changes.map((c) => c.field) }, 'Team change processed');
  }
}

async function fanOut(args: {
  teamId: Types.ObjectId;
  eventId: string;
  changes: FieldChange[];
  teamShort: string;
  teamName: string;
  pusher: Pusher;
}) {
  const { teamId, eventId, changes, teamShort, teamName, pusher } = args;
  const subscriptions = await SubscriptionModel.find({ teamId }, { userId: 1, fields: 1 }).lean();

  const now = new Date();
  // Subscribers with the same field filter see the same changes, so write the wording once per filter.
  // Seeded by the event id: every follower reads the same line, and a replay writes identical text.
  const copyCache = new Map<string, { headline: string; message: string }>();
  const copyFor = (subset: FieldChange[]) => {
    const key = subset.map((c) => c.field).join(',');
    let copy = copyCache.get(key);
    if (!copy) copyCache.set(key, (copy = notificationCopy({ teamShort, teamName, changes: subset, seed: eventId })));
    return copy;
  };
  const pending = subscriptions
    .map((sub) => ({ userId: sub.userId, changes: changesForSubscriber(changes, sub.fields) }))
    .filter((n) => n.changes.length > 0)
    .map((n) => ({ ...n, ...copyFor(n.changes) }));
  if (pending.length === 0) return;

  // Persist FIRST (so offline users get it on next login), then push to whoever is online.
  const result = await NotificationModel.bulkWrite(
    pending.map((n) => ({
      updateOne: {
        filter: { userId: n.userId, eventId },
        update: {
          $setOnInsert: {
            userId: n.userId,
            eventId,
            teamId,
            teamShort,
            teamName,
            headline: n.headline,
            message: n.message,
            changes: n.changes,
            read: false,
            createdAt: now,
          },
        },
        upsert: true,
        timestamps: false,
      },
    })),
    { ordered: false },
  );

  // Only push notifications that were actually created now (not replays of an already-handled event).
  for (const [index, id] of Object.entries(result.upsertedIds)) {
    const n = pending[Number(index)]!;
    const userId = String(n.userId);
    pusher.sendToUser(userId, {
      type: 'notification',
      notification: toNotificationDTO({
        _id: id,
        teamId,
        teamShort,
        teamName,
        headline: n.headline,
        message: n.message,
        changes: n.changes,
        read: false,
        createdAt: now,
      }),
    });
  }
}

// ---------------------------------------------------------------------------------------------
// Watcher lifecycle
// ---------------------------------------------------------------------------------------------

/** Make sure every team has a baseline snapshot before we start diffing. */
async function ensureSnapshots() {
  const [teams, existing] = await Promise.all([
    TeamModel.find().lean(),
    TeamSnapshotModel.find({}, { _id: 1 }).lean(),
  ]);
  const have = new Set(existing.map((s) => String(s._id)));
  const missing = teams.filter((t) => !have.has(String(t._id)));
  if (missing.length === 0) return;
  await TeamSnapshotModel.insertMany(missing.map((t) => ({ _id: t._id, values: pickNotifiable(t) })), { ordered: false });
}

export type TeamWatcher = WatcherHandle;

/**
 * Watches the `teams` collection forever. Sources: admin API, scripts, mongosh, Compass, anything.
 * Durable: resumes from the last saved token after restarts, so nothing is missed.
 */
export function startTeamWatcher(pusher: Pusher): TeamWatcher {
  return watchCollection({
    name: 'teams',
    collection: () => TeamModel.collection,
    pipeline: [{ $match: { operationType: { $in: ['update', 'replace'] } } }],
    durable: true,
    onStart: ensureSnapshots,
    onEvent: (event) => processTeamChange(event, pusher),
  });
}
