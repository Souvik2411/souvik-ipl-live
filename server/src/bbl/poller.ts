/**
 * Live BBL score source. Polls Sportmonks and writes each fixture's scorecard into `bbl_matches`.
 * Like the simulator, it never talks to clients: the `bbl_matches` change stream pushes to /ws/score.
 *
 * Budget-aware (the free plan allows 180 calls an hour per endpoint):
 * - the fixture list is refreshed every 30 minutes;
 * - /livescores (one call covers every live match) is polled only while a match is due or in play;
 * - otherwise it sleeps until shortly before the next start.
 * Only one server instance polls at a time (a lease in MongoDB), so a laptop and the cloud
 * sharing one database don't double the calls.
 */
import crypto from 'node:crypto';
import os from 'node:os';
import { logger } from '../lib/logger';
import { acquireLease, releaseLease } from '../lib/lease';
import { FeedStatusModel } from '../models';
import { bblId, phaseOf, toMatchDTO, toUpcoming } from './normalize';
import { SportmonksError, type RateLimit, type SmFixture, type SportmonksClient } from './sportmonks';
import { bblCollection, type BblMatchDoc } from './store';

const LEASE_NAME = 'bbl-poller';
const LEASE_TTL_MS = 2 * 60_000;
const SCHEDULE_EVERY_MS = 30 * 60_000;
/** Start polling this long before the scheduled start (toss, line-ups, early starts). */
const LEAD_MS = 15 * 60_000;
/** A match that hasn't been seen live this long after its start time stops being polled. */
const GIVE_UP_MS = 12 * 60 * 60_000;
/** A due match missing from /livescores is looked up directly, at most this often. */
const DETAIL_EVERY_MS = 2 * 60_000;
const FOLLOWER_RETRY_MS = 30_000;
const RATE_LIMITED_MS = 5 * 60_000;
const LOW_BUDGET = 15;

const log = logger.child({ feed: 'bbl' });
const DAY = 864e5;
const ymd = (d: Date) => d.toISOString().slice(0, 10);

export function fingerprint(match: unknown): string {
  return crypto.createHash('sha1').update(JSON.stringify(match)).digest('hex');
}

export interface PollerOptions {
  client: SportmonksClient;
  leagueId: number;
  pollMs: number;
  owner?: string;
  now?: () => Date;
}

export function createBblPoller(opts: PollerOptions) {
  const owner = opts.owner ?? `${os.hostname()}:${process.pid}:${crypto.randomBytes(3).toString('hex')}`;
  const now = opts.now ?? (() => new Date());
  let lastScheduleAt = 0;
  let rateLimit: RateLimit | null = null;
  const lastDetailAt = new Map<string, number>();

  const track = <T extends { rateLimit: RateLimit | null }>(res: T) => {
    if (res.rateLimit) rateLimit = res.rateLimit;
    return res;
  };

  /** Saves one fixture. Writes only when the scorecard changed, so idle polls don't wake every viewer. */
  async function saveFixture(f: SmFixture, at: Date) {
    const _id = bblId(f.id);
    const phase = phaseOf(f.status);
    const base = { source: 'bbl' as const, fixtureId: f.id, startsAt: new Date(f.starting_at), status: f.status, upcoming: toUpcoming(f) };
    const existing = await bblCollection().findOne({ _id }, { projection: { hash: 1, phase: 1, finishedAt: 1, match: 1 } });

    if (phase === 'scheduled') {
      // The fixture list can lag behind /livescores: never move a started match back to "not started".
      const { status, ...meta } = base;
      await bblCollection().updateOne(
        { _id },
        { $set: { ...meta, ...(!existing || existing.phase === 'scheduled' ? { status } : {}), updatedAt: at }, $setOnInsert: { phase, finishedAt: null, match: null, hash: null } },
        { upsert: true },
      );
      return;
    }
    // The fixture list carries no balls: never let it wipe a scorecard we already have.
    const hasDetail = f.balls != null;
    if (!hasDetail && existing?.match) {
      if (existing.phase !== phase) await bblCollection().updateOne({ _id }, { $set: { phase, status: f.status, finishedAt: existing.finishedAt ?? (phase === 'finished' ? at : null) } });
      return;
    }
    const match = hasDetail ? toMatchDTO(f, at) : null;
    const hash = match ? fingerprint({ ...match, updatedAt: undefined }) : null;
    if (existing && existing.hash === hash && existing.phase === phase) return;

    const finishedAt = phase === 'finished' ? (existing?.finishedAt ?? at) : null;
    await bblCollection().updateOne({ _id }, { $set: { ...base, phase, finishedAt, match, hash, updatedAt: at } }, { upsert: true });
    if (existing?.phase !== phase) log.info({ fixture: f.id, status: f.status }, 'BBL match status changed');
  }

  /** Refreshes upcoming and recent fixtures, and fetches the latest results' scorecards once. */
  async function refreshSchedule(at: Date) {
    const { data } = track(await opts.client.fixtures(opts.leagueId, ymd(new Date(at.getTime() - 3 * DAY)), ymd(new Date(at.getTime() + 10 * DAY))));
    for (const f of data.filter((x) => x.league_id === opts.leagueId)) {
      const existing = await bblCollection().findOne({ _id: bblId(f.id) }, { projection: { phase: 1 } });
      // Discovered already finished (e.g. the server was down): don't pretend it "just" finished.
      const phase = phaseOf(f.status);
      if (!existing && phase === 'finished') {
        const startsAt = new Date(f.starting_at);
        await bblCollection().insertOne({
          _id: bblId(f.id),
          source: 'bbl',
          fixtureId: f.id,
          startsAt,
          status: f.status,
          phase,
          finishedAt: new Date(Math.min(at.getTime(), startsAt.getTime() + 4 * 3600_000)),
          upcoming: toUpcoming(f),
          match: null,
          hash: null,
          updatedAt: at,
        });
      } else {
        await saveFixture(f, at);
      }
    }
    // The board shows the latest result when nothing is live: make sure the latest two have scorecards.
    const missing = await bblCollection().find({ source: 'bbl', phase: 'finished', match: null }).sort({ startsAt: -1 }).limit(2).toArray();
    for (const d of missing) await saveFixture(track(await opts.client.fixture(d.fixtureId)).data, at);
  }

  async function dueFixtures(at: Date): Promise<BblMatchDoc[]> {
    return bblCollection()
      .find({
        source: 'bbl',
        $or: [
          { phase: 'live' },
          { phase: 'scheduled', startsAt: { $lte: new Date(at.getTime() + LEAD_MS), $gte: new Date(at.getTime() - GIVE_UP_MS) } },
        ],
      })
      .toArray();
  }

  async function pollLive(due: BblMatchDoc[], at: Date) {
    const { data } = track(await opts.client.livescores());
    const seen = new Set<string>();
    for (const f of data.filter((x) => x.league_id === opts.leagueId)) {
      seen.add(bblId(f.id));
      await saveFixture(f, at);
    }
    // Not in /livescores: it may have just finished, or not started yet. Look it up directly, sparingly.
    for (const d of due) {
      if (seen.has(d._id)) continue;
      const started = d.phase === 'live' || at.getTime() > d.startsAt.getTime();
      if (!started || at.getTime() - (lastDetailAt.get(d._id) ?? 0) < DETAIL_EVERY_MS) continue;
      lastDetailAt.set(d._id, at.getTime());
      await saveFixture(track(await opts.client.fixture(d.fixtureId)).data, at);
    }
  }

  async function nextStartDelay(at: Date): Promise<number> {
    const next = await bblCollection().find({ source: 'bbl', phase: 'scheduled', startsAt: { $gt: at } }).sort({ startsAt: 1 }).limit(1).next();
    const untilDue = next ? next.startsAt.getTime() - LEAD_MS - at.getTime() : Infinity;
    const untilSchedule = lastScheduleAt + SCHEDULE_EVERY_MS - at.getTime();
    return Math.max(10_000, Math.min(untilDue, untilSchedule));
  }

  /**
   * One step of the loop. Returns how long to wait before the next step.
   * Exposed so tests can drive the poller without timers.
   */
  async function step(): Promise<number> {
    const at = now();
    if (!(await acquireLease(LEASE_NAME, owner, LEASE_TTL_MS, at))) return FOLLOWER_RETRY_MS;

    let delay: number;
    let error: string | null = null;
    let tracking: string[] = [];
    try {
      if (at.getTime() - lastScheduleAt >= SCHEDULE_EVERY_MS) {
        await refreshSchedule(at);
        lastScheduleAt = at.getTime();
      }
      const due = await dueFixtures(at);
      tracking = due.map((d) => `${d.upcoming.home.short} v ${d.upcoming.away.short}`);
      if (due.length > 0) {
        await pollLive(due, at);
        delay = rateLimit && rateLimit.remaining < LOW_BUDGET ? Math.max(opts.pollMs, 120_000) : opts.pollMs;
      } else {
        delay = await nextStartDelay(at);
      }
    } catch (err) {
      error = err instanceof Error ? err.message : String(err);
      delay = err instanceof SportmonksError && err.status === 429 ? RATE_LIMITED_MS : Math.max(opts.pollMs, 60_000);
      log.warn({ err: error }, 'BBL poll failed');
    }

    await FeedStatusModel.updateOne(
      { _id: 'bbl' },
      {
        $set: {
          owner,
          lastPollAt: at,
          ...(error ? {} : { lastSuccessAt: at }),
          lastError: error,
          rateLimit,
          tracking,
          nextPollAt: new Date(at.getTime() + delay),
        },
      },
      { upsert: true },
    );
    return delay;
  }

  let stopped = true;
  let timer: NodeJS.Timeout | undefined;
  let running: Promise<void> | undefined;

  const loop = () => {
    running = step()
      .catch((err) => {
        log.error({ err }, 'BBL poller step crashed');
        return 60_000;
      })
      .then((delay) => {
        if (!stopped) timer = setTimeout(loop, delay);
      });
  };

  return {
    owner,
    step,
    start() {
      stopped = false;
      loop();
      log.info({ owner, pollSeconds: opts.pollMs / 1000 }, 'BBL poller running');
    },
    async stop() {
      stopped = true;
      clearTimeout(timer);
      await running;
      await releaseLease(LEASE_NAME, owner).catch(() => undefined);
    },
  };
}
