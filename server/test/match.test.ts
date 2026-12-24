import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { ScoreMessage } from '@ipl/shared';
import { createApp } from '../src/app';
import {
  BREAK_TICKS,
  advance,
  currentInnings,
  newMatch,
  toMatchDTO,
  type MatchState,
  type Rng,
} from '../src/simulator/match-sim';
import { getLiveMatch, matchCollection } from '../src/simulator/match-store';
import { startScoreStream } from '../src/realtime/score-stream';
import type { WatcherHandle } from '../src/realtime/change-stream';
import { eventually, signInAdmin, signUp } from './helpers';

/** Deterministic PRNG (mulberry32) so simulations are reproducible. */
function seeded(seed: number): Rng {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Plays a whole match, checking cricket invariants after every tick. */
function playToEnd(seed: number) {
  const rng = seeded(seed);
  let m: MatchState = newMatch('RCB', 'CSK', rng, { autoRestart: false });
  const bowlerOfOver = new Map<string, string>();
  let prevBalls = -1;

  for (let tick = 0; tick < 2000 && m.status !== 'completed'; tick++) {
    const next = advance(m, rng);
    if (!next) break;
    m = next;
    const inn = currentInnings(m);
    const dto = toMatchDTO(m);

    expect(inn.wickets).toBeLessThanOrEqual(10);
    expect(inn.balls).toBeLessThanOrEqual(m.totalOvers * 6);
    expect(dto.overs).toMatch(/^\d{1,2}\.[0-5]$/);
    expect(dto.batters.length).toBeLessThanOrEqual(2);
    expect(dto.batters.filter((b) => b.onStrike).length).toBeLessThanOrEqual(1);
    expect(inn.thisOver.filter((b) => b !== 'Wd').length).toBeLessThanOrEqual(6);
    for (const b of inn.bowlers) expect(b.balls).toBeLessThanOrEqual(24); // max 4 overs each
    // Record the bowler on legal deliveries only (a wide doesn't advance the ball count).
    if (dto.bowler && inn.balls !== prevBalls && inn.balls > 0) {
      bowlerOfOver.set(`${m.innings}-${Math.floor((inn.balls - 1) / 6)}`, dto.bowler.name);
    }
    prevBalls = inn.balls;
  }

  // Nobody bowls two consecutive overs.
  for (const [key, name] of bowlerOfOver) {
    const [innings, over] = key.split('-').map(Number);
    if (over! > 0) expect(bowlerOfOver.get(`${innings}-${over! - 1}`)).not.toBe(name);
  }
  return m;
}

describe('match simulator (pure)', () => {
  it('plays 200 full matches without breaking any cricket rule, always producing a result', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const m = playToEnd(seed);
      expect(m.status).toBe('completed');
      expect(m.result).toMatch(/won by|tied/);
      const chase = m.second!;
      if (chase.runs >= m.target!) expect(m.result).toContain('wicket'); // chased it down
    }
  });

  it('message contains every field the brief requires', () => {
    const rng = seeded(7);
    let m = newMatch('MI', 'GT', rng);
    for (let i = 0; i < 40; i++) m = advance(m, rng)!;
    const dto = toMatchDTO(m);

    expect(dto.battingTeam.short).toBeTruthy();
    expect(dto.bowlingTeam.short).toBeTruthy();
    expect(typeof dto.runs).toBe('number');
    expect(typeof dto.wickets).toBe('number');
    expect(dto.totalOvers).toBe(20);
    expect(dto.batters[0]).toMatchObject({ name: expect.any(String), runs: expect.any(Number), balls: expect.any(Number) });
    expect(dto.bowler).toMatchObject({ overs: expect.any(String), runs: expect.any(Number), wickets: expect.any(Number) });
    expect(Array.isArray(dto.thisOver)).toBe(true);
  });

  it('innings break sets the target, then the chase shows what is needed', () => {
    const rng = seeded(3);
    let m = newMatch('KKR', 'SRH', rng);
    while (m.status !== 'innings_break') m = advance(m, rng)!;
    expect(m.target).toBe(m.first.runs + 1);
    for (let i = 0; i < BREAK_TICKS; i++) m = advance(m, rng)!;

    const dto = toMatchDTO(m);
    expect(dto.innings).toBe(2);
    expect(dto.lastEvent?.kind).toBe('SECOND_INNINGS');
    expect(dto.need).toEqual({ runs: m.target, balls: 120, requiredRate: expect.any(Number) });
    expect(dto.firstInnings?.runs).toBe(m.first.runs);
  });

  it('a paused match does not advance', () => {
    const m = { ...newMatch('DC', 'LSG', seeded(1)), status: 'paused' as const };
    expect(advance(m, seeded(1))).toBeNull();
  });
});

describe('live score feed + admin controls (real change streams)', () => {
  const app = createApp();
  let stream: WatcherHandle;
  let messages: ScoreMessage[];

  beforeEach(async () => {
    messages = [];
    stream = startScoreStream({ broadcast: (m) => messages.push(m) }, 'simulator');
    await stream.ready;
  });
  afterEach(async () => {
    await stream.stop();
    await matchCollection().deleteMany({});
  });

  it('every write to the match document is pushed to score viewers', async () => {
    const rng = seeded(11);
    const m = newMatch('PBKS', 'RR', rng);
    await matchCollection().insertOne(m);
    const next = advance(m, rng)!;
    await matchCollection().replaceOne({ _id: 'live' }, next);

    await eventually(() => {
      const last = messages.at(-1)?.board.matches[0];
      expect(last?.lastEvent?.seq).toBe(next.seq);
      expect(last?.overs).toBe(toMatchDTO(next).overs);
    });
  });

  it('admin can start, pause and resume; regular users cannot', async () => {
    const user = await signUp(app, 'Viewer');
    expect((await request(app).post('/api/admin/match/start').set('Cookie', user.cookie).send({ home: 'MI', away: 'CSK' })).status).toBe(403);

    const admin = await signInAdmin(app);
    const started = await request(app).post('/api/admin/match/start').set('Cookie', admin.cookie).send({ home: 'MI', away: 'CSK' });
    expect(started.status).toBe(200);
    expect(started.body.match.status).toBe('live');

    const paused = await request(app).post('/api/admin/match/pause').set('Cookie', admin.cookie);
    expect(paused.body.match.status).toBe('paused');
    expect((await request(app).post('/api/admin/match/pause').set('Cookie', admin.cookie)).status).toBe(409);

    const resumed = await request(app).post('/api/admin/match/resume').set('Cookie', admin.cookie);
    expect(resumed.body.match.status).toBe('live');

    const same = await request(app).post('/api/admin/match/start').set('Cookie', admin.cookie).send({ home: 'MI', away: 'MI' });
    expect(same.status).toBe(400);

    expect((await request(app).get('/api/match')).body.board.matches[0].status).toBe('live'); // public read
  });

  it("a simulator tick based on stale state can't overwrite an admin action", async () => {
    const rng = seeded(5);
    const before = newMatch('GT', 'LSG', rng);
    await matchCollection().insertOne(before);
    const admin = await signInAdmin(app);
    await request(app).post('/api/admin/match/pause').set('Cookie', admin.cookie);

    // The simulator read `before`, computed the next ball, and now tries to write it.
    const stale = advance(before, rng)!;
    const res = await matchCollection().replaceOne({ _id: 'live', seq: before.seq }, stale);
    expect(res.matchedCount).toBe(0);
    expect((await getLiveMatch())?.status).toBe('paused');
  });
});
