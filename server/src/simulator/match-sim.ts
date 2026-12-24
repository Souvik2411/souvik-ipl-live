/**
 * Ball-by-ball T20 match simulator: pure functions, no I/O.
 * `advance(state, rng)` returns the next state (or null when nothing should change).
 * The runner persists each state to MongoDB; the change stream then pushes it to clients.
 */
import {
  TEAM_SHORTS,
  formatOvers,
  type MatchDTO,
  type MatchEvent,
  type MatchEventKind,
  type MatchSpeed,
  type MatchStatus,
  type TeamRef,
  type TeamShort,
} from '@ipl/shared';
import { SQUADS } from '../data/squads';
import { TEAMS } from '../data/teams';

export const TOTAL_OVERS = 20;
const BALLS_PER_OVER = 6;
const MAX_WICKETS = 10;
/** Ticks to wait at the innings break / before auto-starting the next match. */
export const BREAK_TICKS = 4;
export const RESTART_TICKS = 10;

export type Rng = () => number;

export interface BatState {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  out: boolean;
}

export interface BowlState {
  name: string;
  balls: number;
  runs: number;
  wickets: number;
}

export interface InningsState {
  batting: TeamShort;
  bowling: TeamShort;
  runs: number;
  wickets: number;
  /** Legal deliveries bowled. */
  balls: number;
  extras: number;
  batters: BatState[]; // full batting order
  strikerIdx: number;
  nonStrikerIdx: number;
  nextBatterIdx: number;
  bowlers: BowlState[]; // 5 bowlers, 4 overs each
  bowlerIdx: number;
  thisOver: string[];
  /** The last over finished; the next ball starts a new over. */
  overComplete: boolean;
}

export interface MatchState {
  _id: 'live';
  status: MatchStatus;
  /** Status to return to when an admin resumes a paused match. */
  pausedFrom?: MatchStatus | null;
  speed: MatchSpeed;
  autoRestart: boolean;
  home: TeamShort;
  away: TeamShort;
  totalOvers: number;
  innings: 1 | 2;
  first: InningsState;
  second: InningsState | null;
  target: number | null;
  result: string | null;
  lastEvent: MatchEvent | null;
  /** Increments on every change; also used for optimistic concurrency when writing. */
  seq: number;
  idleTicks: number;
  updatedAt: Date;
}

// ---------------------------------------------------------------------------------------------

const teamRef = (short: TeamShort): TeamRef => ({ short, name: TEAMS.find((t) => t.short === short)!.name });
/** "Quinton de Kock" -> "de Kock", "MS Dhoni" -> "Dhoni": drop only the first name. */
const surname = (name: string) => name.split(' ').slice(1).join(' ') || name;

function newInnings(batting: TeamShort, bowling: TeamShort): InningsState {
  return {
    batting,
    bowling,
    runs: 0,
    wickets: 0,
    balls: 0,
    extras: 0,
    batters: SQUADS[batting].batting.map((name) => ({ name, runs: 0, balls: 0, fours: 0, sixes: 0, out: false })),
    strikerIdx: 0,
    nonStrikerIdx: 1,
    nextBatterIdx: 2,
    bowlers: SQUADS[bowling].bowling.map((name) => ({ name, balls: 0, runs: 0, wickets: 0 })),
    bowlerIdx: 0,
    thisOver: [],
    overComplete: false,
  };
}

export function newMatch(
  home: TeamShort,
  away: TeamShort,
  rng: Rng,
  opts: { speed?: MatchSpeed; autoRestart?: boolean; seq?: number } = {},
): MatchState {
  // Toss: either side may bat first.
  const [batFirst, bowlFirst] = rng() < 0.5 ? [home, away] : [away, home];
  const seq = (opts.seq ?? 0) + 1;
  return {
    _id: 'live',
    status: 'live',
    speed: opts.speed ?? 'normal',
    autoRestart: opts.autoRestart ?? true,
    home,
    away,
    totalOvers: TOTAL_OVERS,
    innings: 1,
    first: newInnings(batFirst, bowlFirst),
    second: null,
    target: null,
    result: null,
    lastEvent: { seq, kind: 'MATCH_START', text: `${teamRef(home).name} v ${teamRef(away).name}: ${batFirst} will bat first` },
    seq,
    idleTicks: 0,
    updatedAt: new Date(),
  };
}

export function randomFixture(rng: Rng): [TeamShort, TeamShort] {
  const home = TEAM_SHORTS[Math.floor(rng() * TEAM_SHORTS.length)]!;
  const others = TEAM_SHORTS.filter((t) => t !== home);
  return [home, others[Math.floor(rng() * others.length)]!];
}

export const currentInnings = (m: MatchState) => m.second ?? m.first;

// ---------------------------------------------------------------------------------------------
// One delivery

type Outcome = { kind: 'WIDE' } | { kind: 'WICKET' } | { kind: 'RUNS'; runs: 0 | 1 | 2 | 3 | 4 | 6 };

/** Modern-IPL outcome weights (first-innings average ~180), adjusted for powerplay and death overs. */
function pickOutcome(rng: Rng, over: number): Outcome {
  const powerplay = over < 6;
  const death = over >= 16;
  const table: [Outcome, number][] = [
    [{ kind: 'RUNS', runs: 0 }, powerplay ? 36 : death ? 27 : 33],
    [{ kind: 'RUNS', runs: 1 }, death ? 30 : 35],
    [{ kind: 'RUNS', runs: 2 }, 8],
    [{ kind: 'RUNS', runs: 3 }, 1],
    [{ kind: 'RUNS', runs: 4 }, powerplay ? 15 : death ? 14 : 12],
    [{ kind: 'RUNS', runs: 6 }, death ? 10 : powerplay ? 5 : 7],
    [{ kind: 'WICKET' }, death ? 6 : 4.5],
    [{ kind: 'WIDE' }, 2.5],
  ];
  const total = table.reduce((s, [, w]) => s + w, 0);
  let roll = rng() * total;
  for (const [outcome, weight] of table) {
    if ((roll -= weight) < 0) return outcome;
  }
  return { kind: 'RUNS', runs: 0 };
}

function bowlBall(m: MatchState, rng: Rng): MatchEvent {
  const inn = currentInnings(m);

  if (inn.overComplete) {
    inn.thisOver = [];
    inn.overComplete = false;
    // Rotate 5 bowlers: everyone bowls 4 overs and nobody bowls two in a row.
    inn.bowlerIdx = Math.floor(inn.balls / BALLS_PER_OVER) % inn.bowlers.length;
  }

  const bowler = inn.bowlers[inn.bowlerIdx]!;
  const striker = inn.batters[inn.strikerIdx]!;
  const outcome = pickOutcome(rng, Math.floor(inn.balls / BALLS_PER_OVER));
  const seq = m.seq + 1;
  let kind: MatchEventKind;
  let text: string;

  if (outcome.kind === 'WIDE') {
    inn.runs += 1;
    inn.extras += 1;
    bowler.runs += 1;
    inn.thisOver.push('Wd');
    return { seq, kind: 'WIDE', text: `Wide from ${surname(bowler.name)}` };
  }

  inn.balls += 1;
  bowler.balls += 1;
  striker.balls += 1;

  if (outcome.kind === 'WICKET') {
    striker.out = true;
    inn.wickets += 1;
    bowler.wickets += 1;
    inn.thisOver.push('W');
    kind = 'WICKET';
    text = `OUT! ${striker.name} falls for ${striker.runs} (${striker.balls}). ${surname(bowler.name)} strikes`;
    if (inn.wickets < MAX_WICKETS) inn.strikerIdx = inn.nextBatterIdx++; // new batter takes strike
  } else {
    const { runs } = outcome;
    striker.runs += runs;
    inn.runs += runs;
    bowler.runs += runs;
    if (runs === 4) striker.fours += 1;
    if (runs === 6) striker.sixes += 1;
    inn.thisOver.push(runs === 0 ? '•' : String(runs));
    kind = runs === 4 ? 'FOUR' : runs === 6 ? 'SIX' : runs === 0 ? 'DOT' : 'RUNS';
    text =
      runs === 6
        ? `SIX! ${striker.name} clears the rope off ${surname(bowler.name)}`
        : runs === 4
          ? `FOUR! ${striker.name} finds the boundary`
          : runs === 0
            ? `Dot ball. ${surname(bowler.name)} beats ${surname(striker.name)}`
            : `${surname(striker.name)} takes ${runs} run${runs > 1 ? 's' : ''}`;
    if (runs % 2 === 1) [inn.strikerIdx, inn.nonStrikerIdx] = [inn.nonStrikerIdx, inn.strikerIdx];
  }

  if (inn.balls % BALLS_PER_OVER === 0) {
    inn.overComplete = true;
    [inn.strikerIdx, inn.nonStrikerIdx] = [inn.nonStrikerIdx, inn.strikerIdx]; // ends change
  }
  return { seq, kind, text };
}

function inningsOver(m: MatchState): boolean {
  const inn = currentInnings(m);
  if (inn.wickets >= MAX_WICKETS || inn.balls >= m.totalOvers * BALLS_PER_OVER) return true;
  return m.innings === 2 && m.target !== null && inn.runs >= m.target;
}

function resultText(m: MatchState): string {
  const chase = m.second!;
  const target = m.target!;
  if (chase.runs >= target) {
    const wkts = MAX_WICKETS - chase.wickets;
    return `${teamRef(chase.batting).name} won by ${wkts} wicket${wkts === 1 ? '' : 's'}`;
  }
  if (chase.runs === target - 1) return 'Match tied';
  const margin = target - 1 - chase.runs;
  return `${teamRef(chase.bowling).name} won by ${margin} run${margin === 1 ? '' : 's'}`;
}

// ---------------------------------------------------------------------------------------------

/** Advances the match by one tick. Returns null when the state should not change (paused). */
export function advance(prev: MatchState, rng: Rng): MatchState | null {
  const m = structuredClone(prev);
  m.updatedAt = new Date();

  switch (m.status) {
    case 'paused':
    case 'interrupted': // real matches only; the simulator never interrupts itself
      return null;

    case 'innings_break': {
      if (++m.idleTicks < BREAK_TICKS) return m;
      m.second = newInnings(m.first.bowling, m.first.batting);
      m.innings = 2;
      m.status = 'live';
      m.idleTicks = 0;
      m.seq += 1;
      m.lastEvent = {
        seq: m.seq,
        kind: 'SECOND_INNINGS',
        text: `${teamRef(m.second.batting).name} need ${m.target} to win off ${m.totalOvers} overs`,
      };
      return m;
    }

    case 'completed': {
      if (!m.autoRestart) return null;
      if (++m.idleTicks < RESTART_TICKS) return m;
      const [home, away] = randomFixture(rng);
      return newMatch(home, away, rng, { speed: m.speed, autoRestart: m.autoRestart, seq: m.seq });
    }

    case 'live': {
      const event = bowlBall(m, rng);
      m.seq = event.seq;
      m.lastEvent = event;

      if (inningsOver(m)) {
        const inn = currentInnings(m);
        if (m.innings === 1) {
          m.status = 'innings_break';
          m.target = inn.runs + 1;
          m.idleTicks = 0;
          m.lastEvent = {
            ...event,
            kind: event.kind === 'WICKET' || event.kind === 'FOUR' || event.kind === 'SIX' ? event.kind : 'INNINGS_BREAK',
            text: `${event.text}. Innings over: ${inn.batting} ${inn.runs}/${inn.wickets}. Target ${m.target}`,
          };
        } else {
          m.status = 'completed';
          m.result = resultText(m);
          m.idleTicks = 0;
          m.lastEvent = { ...event, text: `${event.text}. ${m.result}!` };
        }
      }
      return m;
    }
  }
}

// ---------------------------------------------------------------------------------------------

const rate = (runs: number, balls: number) => (balls === 0 ? 0 : Math.round((runs / (balls / 6)) * 100) / 100);

/** Public view of the match: exactly what goes over the live-score WebSocket. */
export function toMatchDTO(m: MatchState): MatchDTO {
  const inn = currentInnings(m);
  const atCrease = [inn.strikerIdx, inn.nonStrikerIdx]
    .map((idx) => ({ idx, b: inn.batters[idx] }))
    .filter((x): x is { idx: number; b: BatState } => Boolean(x.b) && !x.b!.out);
  const bowler = inn.balls > 0 || inn.thisOver.length > 0 ? inn.bowlers[inn.bowlerIdx] : undefined;
  const ballsLeft = m.totalOvers * 6 - inn.balls;

  return {
    id: 'sim:live',
    source: 'simulator',
    title: 'Simulated match',
    venue: TEAMS.find((t) => t.short === m.home)?.homeGround ?? null,
    startsAt: null,
    status: m.status,
    speed: m.speed,
    autoRestart: m.autoRestart,
    innings: m.innings,
    battingTeam: teamRef(inn.batting),
    bowlingTeam: teamRef(inn.bowling),
    runs: inn.runs,
    wickets: inn.wickets,
    overs: formatOvers(inn.balls),
    totalOvers: m.totalOvers,
    runRate: rate(inn.runs, inn.balls),
    batters: atCrease.map(({ idx, b }) => ({
      name: b.name,
      runs: b.runs,
      balls: b.balls,
      fours: b.fours,
      sixes: b.sixes,
      onStrike: idx === inn.strikerIdx,
    })),
    bowler: bowler
      ? { name: bowler.name, overs: formatOvers(bowler.balls), runs: bowler.runs, wickets: bowler.wickets }
      : null,
    thisOver: inn.thisOver,
    thisOverRuns: inn.thisOver.reduce((sum, b) => sum + (b === 'Wd' ? 1 : Number(b) || 0), 0),
    dls: false,
    target: m.target,
    need:
      m.innings === 2 && m.target !== null
        ? {
            runs: Math.max(m.target - inn.runs, 0),
            balls: ballsLeft,
            requiredRate: rate(Math.max(m.target - inn.runs, 0), ballsLeft),
          }
        : null,
    firstInnings:
      m.innings === 2 || m.status === 'innings_break'
        ? { team: teamRef(m.first.batting), runs: m.first.runs, wickets: m.first.wickets, overs: formatOvers(m.first.balls) }
        : null,
    result: m.result,
    lastEvent: m.lastEvent,
    updatedAt: new Date(m.updatedAt).toISOString(),
  };
}
