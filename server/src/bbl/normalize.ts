/**
 * Turns a Sportmonks fixture into our scorecard shape (MatchDTO). Pure functions, no I/O,
 * so they're tested directly against provider-shaped data.
 */
import { formatOvers, type MatchDTO, type MatchEventKind, type MatchStatus, type TeamRef, type UpcomingMatch } from '@ipl/shared';
import type { SmBall, SmFixture, SmScore, SmTeam } from './sportmonks';

export const COMPETITION = 'Big Bash League';

/** Where a fixture is in its life: drives how often we poll it and where the board shows it. */
export type Phase = 'scheduled' | 'live' | 'finished';

const FINISHED = new Set(['Finished', 'Aban.', 'Cancl.', 'Postp.']);
const INTERRUPTED = new Set(['Int.', 'Delayed', 'Lunch', 'Tea Break', 'Dinner']);

export function phaseOf(status: string): Phase {
  if (status === 'NS') return 'scheduled';
  return FINISHED.has(status) ? 'finished' : 'live';
}

function statusOf(status: string): MatchStatus {
  if (FINISHED.has(status)) return 'completed';
  if (status === 'Innings Break') return 'innings_break';
  if (INTERRUPTED.has(status)) return 'interrupted';
  return 'live';
}

export const bblId = (fixtureId: number) => `bbl:${fixtureId}`;

function teamRef(team: SmTeam | null | undefined, id: number): TeamRef {
  return team ? { short: team.code, name: team.name, logo: team.image_path ?? null } : { short: '?', name: `Team ${id}`, logo: null };
}

/** Ground name only: the provider's `city` can be long ("Moore Park, Sydney, New South Wales"). */
const venueOf = (f: SmFixture) => f.venue?.name ?? null;
const titleOf = (f: SmFixture) => [COMPETITION, f.round].filter(Boolean).join(' · ');
const isoOf = (s: string) => new Date(s).toISOString();

export function toUpcoming(f: SmFixture): UpcomingMatch {
  return {
    id: bblId(f.id),
    title: titleOf(f),
    home: teamRef(f.localteam, f.localteam_id),
    away: teamRef(f.visitorteam, f.visitorteam_id),
    startsAt: isoOf(f.starting_at),
    venue: venueOf(f),
  };
}

// ---------------------------------------------------------------------------------------------
// Ball helpers
// ---------------------------------------------------------------------------------------------

const isWide = (s: SmScore) => !s.ball && !s.noball;
const overIndex = (b: SmBall) => Math.floor(b.ball + 1e-9);
/** The 6th legal ball of an over (x.6) ends it. */
const endsOver = (b: SmBall) => b.score.ball && Math.round((b.ball - overIndex(b)) * 10) === 6;

/** Runs the ball cost the bowling side, extras included. A wide's `runs` already includes its penalty. */
export const ballRuns = (s: SmScore) => s.runs + s.bye + s.leg_bye + s.noball + s.noball_runs;

/** Runs the batters actually ran (decides whether they changed ends). */
const runsRun = (s: SmScore) => (isWide(s) ? Math.max(s.runs - 1, 0) : s.runs) + s.bye + s.leg_bye;

/** How a ball appears in the "this over" strip: "•", "1", "4", "W", "Wd", "2Wd", "Nb", "1lb", "2b". */
export function ballLabel(s: SmScore): string {
  if (s.is_wicket) return 'W';
  if (isWide(s)) return s.runs > 1 ? `${s.runs}Wd` : 'Wd';
  if (s.noball) return s.runs > 0 ? `Nb+${s.runs}` : 'Nb';
  if (s.leg_bye) return `${s.leg_bye}lb`;
  if (s.bye) return `${s.bye}b`;
  return s.runs === 0 ? '•' : String(s.runs);
}

function eventKind(s: SmScore): MatchEventKind {
  if (s.is_wicket) return 'WICKET';
  if (s.six) return 'SIX';
  if (s.four) return 'FOUR';
  if (isWide(s)) return 'WIDE';
  return ballRuns(s) > 0 ? 'RUNS' : 'DOT';
}

/**
 * Who faces the next ball, worked out from the last one: the batters swap ends after an odd number of
 * runs and again at the end of an over. Returns null when the striker was just dismissed (the new
 * batter isn't known until they face a ball).
 */
export function strikerAfter(last: SmBall): number | null {
  const striker = last.batsman_id;
  const other = [last.batsman_one_on_creeze_id, last.batsman_two_on_creeze_id].find((id) => id != null && id !== striker) ?? null;
  let next: number | null = striker;
  if (runsRun(last.score) % 2 === 1) next = other;
  if (endsOver(last)) next = next === striker ? other : striker;
  return next !== null && next === last.batsmanout_id ? null : next;
}

// ---------------------------------------------------------------------------------------------
// Fixture -> MatchDTO
// ---------------------------------------------------------------------------------------------

const rate = (runs: number, balls: number) => (balls === 0 ? 0 : Math.round((runs / (balls / 6)) * 100) / 100);
const oversText = (o: number) => o.toFixed(1);

export function toMatchDTO(f: SmFixture, now = new Date()): MatchDTO {
  const balls = [...(f.balls ?? [])].sort((a, b) => a.id - b.id);
  const batting = f.batting ?? [];
  const bowling = f.bowling ?? [];
  const runs = f.runs ?? [];
  const last = balls.at(-1);

  const scoreboard = last?.scoreboard ?? 'S1';
  const innings: 1 | 2 = scoreboard === 'S1' ? 1 : 2;
  const inningsBalls = balls.filter((b) => b.scoreboard === scoreboard);
  const legalBalls = inningsBalls.filter((b) => b.score.ball).length;

  // Who's batting: from the balls, else the runs table, else the toss.
  const local = teamRef(f.localteam, f.localteam_id);
  const visitor = teamRef(f.visitorteam, f.visitorteam_id);
  const tossBatFirst =
    f.toss_won_team_id == null
      ? f.localteam_id
      : f.elected === 'bowling'
        ? f.toss_won_team_id === f.localteam_id
          ? f.visitorteam_id
          : f.localteam_id
        : f.toss_won_team_id;
  const battingId = last?.team_id ?? runs.find((r) => r.inning === innings)?.team_id ?? tossBatFirst;
  const [battingTeam, bowlingTeam] = battingId === f.visitorteam_id ? [visitor, local] : [local, visitor];

  const total = runs.find((r) => r.inning === innings && r.team_id === battingId);
  const first = runs.find((r) => r.inning === 1);
  const score = total?.score ?? inningsBalls.reduce((sum, b) => sum + ballRuns(b.score), 0);
  const wickets = total?.wickets ?? inningsBalls.filter((b) => b.score.is_wicket).length;
  const oversBowled = inningsBalls.length ? formatOvers(legalBalls) : oversText(total?.overs ?? 0);
  const legal = inningsBalls.length ? legalBalls : Math.floor(total?.overs ?? 0) * 6 + Math.round(((total?.overs ?? 0) % 1) * 10);

  const status = statusOf(f.status);
  const chasing = innings === 2 || status === 'innings_break';
  const defaultOvers = f.type === 'T10' ? 10 : 20;
  const totalOvers = innings === 2 && f.rpc_overs ? f.rpc_overs : defaultOvers;
  const target = chasing && first ? (f.rpc_target ?? first.score + 1) : null;
  const dls = target !== null && first !== undefined && f.rpc_target != null && f.rpc_target !== first.score + 1;

  // Batters at the crease: the provider's `active` flags, else the last ball's pair minus anyone just out.
  const inningsBatting = batting.filter((b) => b.scoreboard === scoreboard);
  let creaseIds = inningsBatting.filter((b) => b.active).map((b) => b.player_id);
  if (creaseIds.length === 0 && last && last.scoreboard === scoreboard) {
    creaseIds = [last.batsman_one_on_creeze_id, last.batsman_two_on_creeze_id].filter(
      (id): id is number => id != null && id !== last.batsmanout_id,
    );
  }
  const lastInInnings = inningsBalls.at(-1);
  let strikerId = lastInInnings ? strikerAfter(lastInInnings) : null;
  if (strikerId === null || !creaseIds.includes(strikerId)) {
    // The striker was out: the incoming batter (the one who isn't the non-striker) takes strike.
    const nonStriker = lastInInnings ? [lastInInnings.batsman_one_on_creeze_id, lastInInnings.batsman_two_on_creeze_id].find((id) => id != null && id !== lastInInnings.batsmanout_id && id !== strikerId && creaseIds.includes(id)) : undefined;
    strikerId = creaseIds.find((id) => id !== nonStriker) ?? null;
  }
  const batters = creaseIds
    .map((id) => inningsBatting.find((b) => b.player_id === id))
    .filter((b) => b !== undefined)
    .map((b) => ({
      name: b.batsman?.fullname ?? `Player ${b.player_id}`,
      runs: b.score,
      balls: b.ball,
      fours: b.four_x,
      sixes: b.six_x,
      onStrike: status !== 'completed' && b.player_id === strikerId,
    }));

  // Bowler: the provider's `active` flag, else whoever bowled the last ball.
  const inningsBowling = bowling.filter((b) => b.scoreboard === scoreboard);
  const bowlerRow = inningsBowling.find((b) => b.active) ?? inningsBowling.find((b) => b.player_id === lastInInnings?.bowler_id);

  const overBalls = lastInInnings ? inningsBalls.filter((b) => overIndex(b) === overIndex(lastInInnings)) : [];

  const nameOf = (id: number, rows: { player_id: number; name?: string | null }[]) => rows.find((r) => r.player_id === id)?.name ?? null;
  const batterNames = batting.map((b) => ({ player_id: b.player_id, name: b.batsman?.lastname ?? b.batsman?.fullname }));
  const bowlerNames = bowling.map((b) => ({ player_id: b.player_id, name: b.bowler?.lastname ?? b.bowler?.fullname }));

  const ballsLeft = totalOvers * 6 - legal;
  const runsNeeded = target !== null ? Math.max(target - score, 0) : 0;

  return {
    id: bblId(f.id),
    source: 'bbl',
    title: titleOf(f),
    venue: venueOf(f),
    startsAt: isoOf(f.starting_at),
    status,
    innings,
    battingTeam,
    bowlingTeam,
    runs: score,
    wickets,
    overs: oversBowled,
    totalOvers,
    runRate: rate(score, legal),
    batters,
    bowler: bowlerRow
      ? { name: bowlerRow.bowler?.fullname ?? `Player ${bowlerRow.player_id}`, overs: oversText(bowlerRow.overs), runs: bowlerRow.runs, wickets: bowlerRow.wickets }
      : null,
    thisOver: overBalls.map((b) => ballLabel(b.score)),
    thisOverRuns: overBalls.reduce((sum, b) => sum + ballRuns(b.score), 0),
    dls,
    target,
    need: innings === 2 && target !== null ? { runs: runsNeeded, balls: Math.max(ballsLeft, 0), requiredRate: rate(runsNeeded, Math.max(ballsLeft, 0)) } : null,
    firstInnings:
      chasing && first
        ? {
            team: first.team_id === f.visitorteam_id ? visitor : local,
            runs: first.score,
            wickets: first.wickets,
            overs: oversText(first.overs),
          }
        : null,
    result: status === 'completed' ? (f.note || (f.status === 'Aban.' ? 'Match abandoned' : 'Match finished')) : null,
    lastEvent: last
      ? {
          // Every new ball raises the count, so each one is animated exactly once.
          seq: balls.length,
          kind: eventKind(last.score),
          text: [nameOf(last.bowler_id, bowlerNames), nameOf(last.batsman_id, batterNames)].every(Boolean)
            ? `${nameOf(last.bowler_id, bowlerNames)} to ${nameOf(last.batsman_id, batterNames)}: ${last.score.name}`
            : last.score.name,
        }
      : null,
    updatedAt: now.toISOString(),
  };
}
