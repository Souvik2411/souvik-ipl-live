import { z } from 'zod';
import { TEAM_SHORTS } from './teams';

/** `interrupted` = rain or bad light (real matches only); `paused` = an admin paused the simulator. */
export const MATCH_STATUSES = ['live', 'paused', 'innings_break', 'interrupted', 'completed'] as const;
export type MatchStatus = (typeof MATCH_STATUSES)[number];

export const MATCH_SPEEDS = { normal: 3500, fast: 1200 } as const;
export type MatchSpeed = keyof typeof MATCH_SPEEDS;

/** What just happened: the UI animates FOUR / SIX / WICKET. */
export type MatchEventKind =
  | 'DOT'
  | 'RUNS'
  | 'FOUR'
  | 'SIX'
  | 'WICKET'
  | 'WIDE'
  | 'MATCH_START'
  | 'INNINGS_BREAK'
  | 'SECOND_INNINGS'
  | 'MATCH_END';

export interface MatchEvent {
  /** Increases with every state change; clients use it to animate each event exactly once. */
  seq: number;
  kind: MatchEventKind;
  text: string;
}

/** Where the live score comes from: simulated IPL matches, or real Big Bash League matches. */
export const SCORE_SOURCES = ['simulator', 'bbl'] as const;
export type ScoreSource = (typeof SCORE_SOURCES)[number];

export interface TeamRef {
  /** Short code: an IPL code for simulated matches ("CSK"), the data provider's code for BBL ("PS"). */
  short: string;
  name: string;
  /** Logo URL for teams without a bundled logo (BBL). */
  logo?: string | null;
}

export interface BatterLine {
  name: string;
  runs: number;
  balls: number;
  fours: number;
  sixes: number;
  onStrike: boolean;
}

export interface BowlerLine {
  name: string;
  /** e.g. "3.5" */
  overs: string;
  runs: number;
  wickets: number;
}

/** One live-score message. Contains every field required by the brief, plus chase info. */
export interface MatchDTO {
  /** Stable id: "sim:live" or "bbl:<fixture id>". */
  id: string;
  source: ScoreSource;
  /** e.g. "Big Bash League · 11th Match" */
  title: string | null;
  venue: string | null;
  startsAt: string | null;
  status: MatchStatus;
  /** Simulator settings (simulated matches only). */
  speed?: MatchSpeed;
  autoRestart?: boolean;
  innings: 1 | 2;
  battingTeam: TeamRef;
  bowlingTeam: TeamRef;
  runs: number;
  wickets: number;
  /** Overs bowled, e.g. "15.3" */
  overs: string;
  totalOvers: number;
  runRate: number;
  batters: BatterLine[];
  bowler: BowlerLine | null;
  /** Balls of the current over, e.g. ["1","4","W","•"] */
  thisOver: string[];
  /** Runs conceded in the current over, extras included. */
  thisOverRuns: number;
  /** The target was revised by the Duckworth-Lewis-Stern method (rain). */
  dls: boolean;
  target: number | null;
  /** Chase status in the 2nd innings: "need X off Y". */
  need: { runs: number; balls: number; requiredRate: number } | null;
  firstInnings: { team: TeamRef; runs: number; wickets: number; overs: string } | null;
  result: string | null;
  lastEvent: MatchEvent | null;
  updatedAt: string;
}

/** A fixture that hasn't started yet. */
export interface UpcomingMatch {
  id: string;
  title: string | null;
  home: TeamRef;
  away: TeamRef;
  startsAt: string;
  venue: string | null;
}

/**
 * Everything the scorecard shows. `matches` holds the matches in play (two on a double-header day),
 * plus one that just finished; when nothing is in play it holds the latest result.
 */
export interface ScoreBoard {
  source: ScoreSource;
  competition: string | null;
  matches: MatchDTO[];
  next: UpcomingMatch | null;
}

export type ScoreMessage = { type: 'board'; board: ScoreBoard };

/** Health of the live data feed, shown in the admin console. */
export interface FeedHealthDTO {
  source: ScoreSource;
  /** The server instance currently polling (only one polls at a time). */
  pollerActive: boolean;
  lastPollAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  /** Calls left this hour, from the provider's rate-limit headers. */
  rateLimit: { limit: number; remaining: number } | null;
  tracking: string[];
  nextPollAt: string | null;
}

/** "15.3" from 93 legal balls. */
export const formatOvers = (legalBalls: number) => `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;

export const startMatchSchema = z
  .object({ home: z.enum(TEAM_SHORTS), away: z.enum(TEAM_SHORTS) })
  .refine((v) => v.home !== v.away, { message: 'Pick two different teams', path: ['away'] });
export type StartMatchInput = z.infer<typeof startMatchSchema>;

export const matchSettingsSchema = z
  .strictObject({ speed: z.enum(['normal', 'fast']), autoRestart: z.boolean() })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Nothing to change');
export type MatchSettingsInput = z.infer<typeof matchSettingsSchema>;
