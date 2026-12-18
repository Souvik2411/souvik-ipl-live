import { z } from 'zod';
import { TEAM_SHORTS, type TeamShort } from './teams';

export const MATCH_STATUSES = ['live', 'paused', 'innings_break', 'completed'] as const;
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

export interface TeamRef {
  short: TeamShort;
  name: string;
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
  status: MatchStatus;
  speed: MatchSpeed;
  autoRestart: boolean;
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
  target: number | null;
  /** Chase status in the 2nd innings: "need X off Y". */
  need: { runs: number; balls: number; requiredRate: number } | null;
  firstInnings: { team: TeamRef; runs: number; wickets: number; overs: string } | null;
  result: string | null;
  lastEvent: MatchEvent | null;
  updatedAt: string;
}

export type ScoreMessage = { type: 'score'; match: MatchDTO | null };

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
