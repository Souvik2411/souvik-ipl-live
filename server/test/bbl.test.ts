import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import type { MatchDTO, ScoreMessage } from '@ipl/shared';
import { createApp } from '../src/app';
import { ballLabel, phaseOf, strikerAfter, toMatchDTO } from '../src/bbl/normalize';
import { createBblPoller } from '../src/bbl/poller';
import { FixtureSchema, SportmonksError, type ApiResult, type SmBall, type SmFixture, type SportmonksClient } from '../src/bbl/sportmonks';
import { bblCollection, type BblMatchDoc } from '../src/bbl/store';
import { FeedStatusModel } from '../src/models';
import { pickBoard } from '../src/realtime/score-board';
import { startScoreStream } from '../src/realtime/score-stream';
import { eventually, signInAdmin, signUp } from './helpers';

// ---------------------------------------------------------------------------------------------
// Provider-shaped test data (field names as returned by Sportmonks Cricket API v2)
// ---------------------------------------------------------------------------------------------

const score = (name: string, o: Partial<SmBall['score']> = {}): SmBall['score'] => ({
  name,
  runs: 0,
  four: false,
  six: false,
  bye: 0,
  leg_bye: 0,
  noball: 0,
  noball_runs: 0,
  is_wicket: false,
  ball: true,
  ...o,
});
const S = {
  dot: score('No Run'),
  one: score('1 Run', { runs: 1 }),
  two: score('2 Runs', { runs: 2 }),
  four: score('FOUR', { runs: 4, four: true }),
  six: score('SIX', { runs: 6, six: true }),
  out: score('Catch Out', { is_wicket: true }),
  wide: score('1 Wide', { runs: 1, ball: false }),
  wide2: score('2 Wides', { runs: 2, ball: false }),
  lb1: score('1 Leg Bye', { leg_bye: 1 }),
  nb: score('1 No Ball', { noball: 1, ball: false }),
};

let ballId = 1;
function ball(o: { n: number; s: SmBall['score']; striker: number; other: number; bowler?: number; team?: number; sb?: string; out?: number }): SmBall {
  return {
    id: ballId++,
    team_id: o.team ?? 2,
    ball: o.n,
    scoreboard: o.sb ?? 'S2',
    batsman_id: o.striker,
    bowler_id: o.bowler ?? 11,
    batsman_one_on_creeze_id: o.striker,
    batsman_two_on_creeze_id: o.other,
    batsmanout_id: o.out ?? null,
    score: o.s,
  };
}

const TEAMS = {
  localteam: { id: 1, name: 'Perth Scorchers', code: 'PS', image_path: 'https://cdn.sportmonks.com/images/cricket/teams/1.png' },
  visitorteam: { id: 2, name: 'Sydney Sixers', code: 'SS', image_path: null },
};
const player = (id: number, fullname: string) => ({ id, fullname, lastname: fullname.split(' ').at(-1)! });

/** A chase in the 2nd innings: Sixers need a DLS-revised 131 off 16 overs after Scorchers made 153/8. */
function chaseFixture(over: SmBall[], o: Partial<SmFixture> = {}): SmFixture {
  return {
    id: 900,
    league_id: 5,
    season_id: 1,
    round: '12th Match',
    localteam_id: 1,
    visitorteam_id: 2,
    starting_at: '2026-12-26T08:15:00.000000Z',
    type: 'T20',
    status: '2nd Innings',
    note: null,
    toss_won_team_id: 2,
    elected: 'bowling',
    winner_team_id: null,
    rpc_target: 131,
    rpc_overs: 16,
    ...TEAMS,
    venue: { name: 'Perth Stadium', city: 'Perth' },
    balls: over,
    batting: [
      { team_id: 2, scoreboard: 'S2', player_id: 21, active: true, score: 40, ball: 25, four_x: 4, six_x: 1, batsman: player(21, 'Josh Philippe') },
      { team_id: 2, scoreboard: 'S2', player_id: 22, active: true, score: 12, ball: 9, four_x: 1, six_x: 0, batsman: player(22, 'Moises Henriques') },
      { team_id: 2, scoreboard: 'S2', player_id: 23, active: false, score: 30, ball: 20, four_x: 3, six_x: 1, batsman: player(23, 'Daniel Hughes') },
    ],
    bowling: [
      { team_id: 1, scoreboard: 'S2', player_id: 11, active: true, overs: 2.3, runs: 20, wickets: 1, bowler: player(11, 'Jhye Richardson') },
      { team_id: 1, scoreboard: 'S2', player_id: 12, active: false, overs: 3, runs: 25, wickets: 0, bowler: player(12, 'Ashton Agar') },
    ],
    runs: [
      { team_id: 1, inning: 1, score: 153, wickets: 8, overs: 20 },
      { team_id: 2, inning: 2, score: 90, wickets: 2, overs: 10.3 },
    ],
    ...o,
  };
}

// ---------------------------------------------------------------------------------------------
// Pure mapping
// ---------------------------------------------------------------------------------------------

describe('BBL: mapping provider data to the scorecard', () => {
  it('labels each kind of ball for the "this over" strip', () => {
    expect([S.dot, S.one, S.four, S.six, S.out, S.wide, S.wide2, S.lb1, S.nb].map(ballLabel)).toEqual(['•', '1', '4', '6', 'W', 'Wd', '2Wd', '1lb', 'Nb']);
  });

  it('works out who is on strike next', () => {
    const at = (n: number, s: SmBall['score'], out?: number) => strikerAfter(ball({ n, s, striker: 21, other: 22, out }));
    expect(at(3.2, S.dot)).toBe(21); // dot: same batter
    expect(at(3.2, S.one)).toBe(22); // single: they cross
    expect(at(3.2, S.lb1)).toBe(22); // leg bye single: they cross too
    expect(at(3.2, S.wide2)).toBe(22); // wide + 1 run: they ran one
    expect(at(3.2, S.wide)).toBe(21); // plain wide: no run
    expect(at(3.6, S.dot)).toBe(22); // end of over: ends swap
    expect(at(3.6, S.one)).toBe(21); // single off the last ball: swap twice
    expect(at(3.2, S.out, 21)).toBeNull(); // striker out: new batter not known yet
  });

  it('maps status strings to phases', () => {
    expect(['NS', '1st Innings', 'Innings Break', 'Int.', 'Finished', 'Aban.'].map(phaseOf)).toEqual([
      'scheduled',
      'live',
      'live',
      'live',
      'finished',
      'finished',
    ]);
  });

  it('builds a full chase scorecard, including a DLS target', () => {
    const over = [
      ball({ n: 10.1, s: S.four, striker: 21, other: 22 }),
      ball({ n: 10.2, s: S.wide, striker: 21, other: 22 }),
      ball({ n: 10.2, s: S.one, striker: 21, other: 22 }),
      ball({ n: 10.3, s: S.six, striker: 22, other: 21 }),
    ];
    const dto = toMatchDTO(chaseFixture(over), new Date('2026-12-26T10:00:00Z'));

    expect(dto).toMatchObject({
      id: 'bbl:900',
      source: 'bbl',
      title: 'Big Bash League · 12th Match',
      venue: 'Perth Stadium',
      status: 'live',
      innings: 2,
      battingTeam: { short: 'SS', name: 'Sydney Sixers' },
      bowlingTeam: { short: 'PS', logo: TEAMS.localteam.image_path },
      runs: 90,
      wickets: 2,
      overs: '0.3', // only this over's balls are in the test data: 3 legal balls
      totalOvers: 16,
      dls: true,
      target: 131,
      thisOver: ['4', 'Wd', '1', '6'],
      thisOverRuns: 12,
      firstInnings: { team: { short: 'PS' }, runs: 153, wickets: 8, overs: '20.0' },
      bowler: { name: 'Jhye Richardson', overs: '2.3', runs: 20, wickets: 1 },
      lastEvent: { seq: 4, kind: 'SIX', text: 'Richardson to Henriques: SIX' },
      result: null,
    });
    expect(dto.need).toEqual({ runs: 41, balls: 93, requiredRate: 2.65 });
    expect(dto.batters.map((b) => [b.name, b.onStrike])).toEqual([
      ['Josh Philippe', false],
      ['Moises Henriques', true], // hit a six: keeps the strike
    ]);
  });

  it('a finished match shows the result and nobody on strike', () => {
    const dto = toMatchDTO(
      chaseFixture([ball({ n: 14.3, s: S.four, striker: 21, other: 22 })], { status: 'Finished', note: 'Sydney Sixers won by 8 wickets' }),
    );
    expect(dto.status).toBe('completed');
    expect(dto.result).toBe('Sydney Sixers won by 8 wickets');
    expect(dto.batters.every((b) => !b.onStrike)).toBe(true);
  });

  it('before the first ball, the batting side comes from the toss', () => {
    const dto = toMatchDTO(chaseFixture([], { status: '1st Innings', runs: [], batting: [], bowling: [], rpc_target: null, rpc_overs: null }));
    // Sixers (visitors) won the toss and chose to bowl: Scorchers bat.
    expect(dto).toMatchObject({ innings: 1, battingTeam: { short: 'PS' }, runs: 0, overs: '0.0', target: null, dls: false, lastEvent: null });
  });

  it('accepts the provider payload as it arrives (numbers as strings, extra fields)', () => {
    const raw = { ...chaseFixture([]), rpc_target: '131', rpc_overs: '16', weather_report: [], localteam_dl_data: {} };
    const parsed = FixtureSchema.parse(raw);
    expect(parsed.rpc_target).toBe(131);
    expect(parsed.rpc_overs).toBe(16);
  });
});

// ---------------------------------------------------------------------------------------------
// What the board shows
// ---------------------------------------------------------------------------------------------

describe('BBL: choosing what the scoreboard shows', () => {
  const now = new Date('2026-12-26T12:00:00Z');
  const m = (id: string) => ({ id }) as MatchDTO;
  const doc = (id: string, phase: BblMatchDoc['phase'], startsAt: string, finishedAt: string | null = null) => ({
    phase,
    startsAt: new Date(startsAt),
    finishedAt: finishedAt ? new Date(finishedAt) : null,
    match: phase === 'scheduled' ? null : m(id),
    upcoming: { id, title: null, home: { short: 'A', name: 'A' }, away: { short: 'B', name: 'B' }, startsAt, venue: null },
  });

  it('double-header: both live matches, earliest first, then the next fixture', () => {
    const board = pickBoard(
      [doc('late', 'live', '2026-12-26T10:15:00Z'), doc('early', 'live', '2026-12-26T07:05:00Z'), doc('next', 'scheduled', '2026-12-27T08:15:00Z')],
      now,
    );
    expect(board.matches.map((x) => x.id)).toEqual(['early', 'late']);
    expect(board.next?.id).toBe('next');
  });

  it('keeps a match that just finished next to the live one, for an hour', () => {
    const docs = [doc('early', 'finished', '2026-12-26T07:05:00Z', '2026-12-26T11:30:00Z'), doc('late', 'live', '2026-12-26T10:15:00Z')];
    expect(pickBoard(docs, now).matches.map((x) => x.id)).toEqual(['late', 'early']);
    expect(pickBoard(docs, new Date('2026-12-26T12:31:00Z')).matches.map((x) => x.id)).toEqual(['late']);
  });

  it('with nothing live, shows the latest result and the next match', () => {
    const board = pickBoard(
      [doc('old', 'finished', '2026-12-22T08:15:00Z', '2026-12-22T11:30:00Z'), doc('last', 'finished', '2026-12-24T08:15:00Z', '2026-12-24T11:30:00Z'), doc('next', 'scheduled', '2026-12-27T08:15:00Z')],
      now,
    );
    expect(board.matches.map((x) => x.id)).toEqual(['last']);
    expect(board.next?.id).toBe('next');
  });
});

// ---------------------------------------------------------------------------------------------
// Poller (real in-memory replica set, fake provider)
// ---------------------------------------------------------------------------------------------

class FakeSportmonks implements SportmonksClient {
  calls: string[] = [];
  schedule: SmFixture[] = [];
  live: SmFixture[] = [];
  details = new Map<number, SmFixture>();
  failWith: SportmonksError | null = null;
  private res<T>(name: string, data: T): Promise<ApiResult<T>> {
    this.calls.push(name);
    if (this.failWith) return Promise.reject(this.failWith);
    return Promise.resolve({ data: structuredClone(data), rateLimit: { limit: 180, remaining: 180 - this.calls.length } });
  }
  livescores() {
    return this.res('livescores', this.live);
  }
  fixtures() {
    return this.res('fixtures', this.schedule.map(({ balls, batting, bowling, runs, ...f }) => f)); // the list has no scorecards
  }
  fixture(id: number) {
    return this.res(`fixture:${id}`, this.details.get(id)!);
  }
}

describe('BBL poller', () => {
  let fake: FakeSportmonks;
  let clock: Date;
  const pollers: ReturnType<typeof createBblPoller>[] = [];
  const poller = (owner: string) => {
    const p = createBblPoller({ client: fake, leagueId: 5, pollMs: 25_000, owner, now: () => clock });
    pollers.push(p);
    return p;
  };

  const live = chaseFixture([ball({ n: 10.1, s: S.four, striker: 21, other: 22 })], { id: 901, starting_at: '2026-12-26T08:15:00Z' });
  const finished = chaseFixture([ball({ n: 14.3, s: S.four, striker: 21, other: 22 })], {
    id: 800,
    starting_at: '2026-12-24T08:15:00Z',
    status: 'Finished',
    note: 'Sixers won',
  });
  const upcoming = chaseFixture([], { id: 902, starting_at: '2026-12-27T08:15:00Z', status: 'NS', balls: undefined, runs: undefined });

  beforeEach(() => {
    fake = new FakeSportmonks();
    fake.schedule = [finished, { ...live, status: 'NS' }, upcoming];
    fake.details.set(800, finished);
    clock = new Date('2026-12-26T06:00:00Z'); // morning: first match at 08:15
  });
  afterEach(async () => {
    await Promise.all(pollers.splice(0).map((p) => p.stop()));
    await bblCollection().deleteMany({});
  });

  it('idle: loads the schedule, fetches the latest result once, then sleeps until shortly before the start', async () => {
    const delay = await poller('a').step();
    expect(fake.calls).toEqual(['fixtures', 'fixture:800']);
    expect((await bblCollection().findOne({ _id: 'bbl:800' }))?.match?.result).toBe('Sixers won');
    expect((await bblCollection().findOne({ _id: 'bbl:901' }))?.phase).toBe('scheduled');
    // 08:15 start - 15 min lead - 06:00 now = 2 h, capped by the 30-minute schedule refresh.
    expect(delay).toBe(30 * 60_000);
  });

  it('in play: polls /livescores, writes only when the score changes, then picks up the result', async () => {
    const p = poller('a');
    await p.step();
    clock = new Date('2026-12-26T09:00:00Z');
    fake.live = [live];

    expect(await p.step()).toBe(25_000);
    const first = await bblCollection().findOne({ _id: 'bbl:901' });
    expect(first).toMatchObject({ phase: 'live', match: { runs: 90, thisOver: ['4'] } });

    // Same data again: no write.
    clock = new Date('2026-12-26T09:00:25Z');
    await p.step();
    expect((await bblCollection().findOne({ _id: 'bbl:901' }))?.updatedAt).toEqual(first?.updatedAt);

    // The match ends and drops out of /livescores: the poller looks it up directly.
    fake.live = [];
    fake.details.set(901, { ...live, status: 'Finished', note: 'Sixers won by 8 wickets' });
    clock = new Date('2026-12-26T11:40:00Z');
    await p.step();
    expect(fake.calls.at(-1)).toBe('fixture:901');
    expect(await bblCollection().findOne({ _id: 'bbl:901' })).toMatchObject({ phase: 'finished', match: { result: 'Sixers won by 8 wickets' } });
  });

  it('only one server instance polls at a time', async () => {
    const a = poller('a');
    const b = poller('b');
    await a.step();
    const callsAfterA = fake.calls.length;
    expect(await b.step()).toBe(30_000); // follower: retries later, calls nothing
    expect(fake.calls.length).toBe(callsAfterA);
  });

  it('backs off for 5 minutes when rate limited, and reports it', async () => {
    fake.failWith = new SportmonksError('GET fixtures: rate limit reached', 429);
    expect(await poller('a').step()).toBe(5 * 60_000);
    expect((await FeedStatusModel.findById('bbl').lean())?.lastError).toMatch(/rate limit/);
  });

  it('every saved change reaches /ws/score viewers as a fresh board', async () => {
    const messages: ScoreMessage[] = [];
    const stream = startScoreStream({ broadcast: (m) => messages.push(m) }, 'bbl');
    await stream.ready;
    try {
      const p = poller('a');
      await p.step();
      clock = new Date('2026-12-26T09:00:00Z');
      fake.live = [live];
      await p.step();
      await eventually(() => {
        const board = messages.at(-1)?.board;
        expect(board?.matches[0]?.id).toBe('bbl:901'); // the live match leads (the board reads the real clock, so don't assume what else it shows)
        expect(board?.next?.id).toBe('bbl:902');
      });
    } finally {
      await stream.stop();
    }
  });
});

describe('feed health endpoint', () => {
  const app = createApp();
  it('is admin-only and reports the configured source', async () => {
    const user = await signUp(app, 'Fan');
    expect((await request(app).get('/api/admin/feed').set('Cookie', user.cookie)).status).toBe(403);
    const admin = await signInAdmin(app);
    const res = await request(app).get('/api/admin/feed').set('Cookie', admin.cookie);
    expect(res.status).toBe(200);
    expect(res.body.feed).toMatchObject({ source: 'simulator', pollerActive: false });
  });
});
