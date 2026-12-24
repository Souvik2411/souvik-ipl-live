/**
 * Minimal Sportmonks Cricket API v2 client: only the endpoints and fields the scorecard uses.
 *
 * External data is validated with Zod, so a surprise in the provider's payload fails loudly here
 * instead of rendering garbage. The API token goes in the query string (the provider's only option),
 * so URLs are never logged and errors only mention the path.
 */
import { z } from 'zod';

const BASE_URL = 'https://cricket.sportmonks.com/api/v2.0/';
const TIMEOUT_MS = 10_000;

const num = z.coerce.number();
const nullableNum = z.union([z.number(), z.string(), z.null()]).optional().transform((v) => (v === null || v === undefined || v === '' ? null : Number(v)));

const TeamSchema = z.object({
  id: z.number(),
  name: z.string(),
  code: z.string(),
  image_path: z.string().nullish(),
});

const PlayerSchema = z.object({
  id: z.number(),
  fullname: z.string(),
  lastname: z.string().nullish(),
});

const ScoreSchema = z.object({
  name: z.string(),
  runs: num,
  four: z.boolean(),
  six: z.boolean(),
  bye: num,
  leg_bye: num,
  noball: num,
  noball_runs: num,
  is_wicket: z.boolean(),
  /** false for wides and no-balls: the delivery doesn't count towards the over. */
  ball: z.boolean(),
});

const BallSchema = z.object({
  id: z.number(),
  team_id: z.number(),
  /** Over.ball, counted from 0: 0.1 is the first ball, 3.6 ends the 4th over. A wide shares the next ball's number. */
  ball: num,
  scoreboard: z.string(),
  batsman_id: z.number(),
  bowler_id: z.number(),
  batsman_one_on_creeze_id: z.number().nullish(),
  batsman_two_on_creeze_id: z.number().nullish(),
  batsmanout_id: z.number().nullish(),
  score: ScoreSchema,
});

const BattingSchema = z.object({
  team_id: z.number(),
  scoreboard: z.string(),
  player_id: z.number(),
  active: z.boolean(),
  score: num,
  ball: num,
  four_x: num,
  six_x: num,
  batsman: PlayerSchema.nullish(),
});

const BowlingSchema = z.object({
  team_id: z.number(),
  scoreboard: z.string(),
  player_id: z.number(),
  active: z.boolean(),
  overs: num,
  runs: num,
  wickets: num,
  bowler: PlayerSchema.nullish(),
});

const RunsSchema = z.object({
  team_id: z.number(),
  inning: num,
  score: num,
  wickets: num,
  overs: num,
});

const VenueSchema = z.object({ name: z.string(), city: z.string().nullish() });

export const FixtureSchema = z.object({
  id: z.number(),
  league_id: z.number(),
  season_id: z.number().nullish(),
  round: z.string().nullish(),
  localteam_id: z.number(),
  visitorteam_id: z.number(),
  starting_at: z.string(),
  type: z.string().nullish(),
  status: z.string(),
  note: z.string().nullish(),
  toss_won_team_id: z.number().nullish(),
  elected: z.string().nullish(),
  winner_team_id: z.number().nullish(),
  rpc_target: nullableNum,
  rpc_overs: nullableNum,
  localteam: TeamSchema.nullish(),
  visitorteam: TeamSchema.nullish(),
  venue: VenueSchema.nullish(),
  balls: z.array(BallSchema).nullish(),
  batting: z.array(BattingSchema).nullish(),
  bowling: z.array(BowlingSchema).nullish(),
  runs: z.array(RunsSchema).nullish(),
});

export type SmFixture = z.infer<typeof FixtureSchema>;
export type SmBall = z.infer<typeof BallSchema>;
export type SmScore = z.infer<typeof ScoreSchema>;
export type SmTeam = z.infer<typeof TeamSchema>;

/** What a live scorecard needs. Ball rows skip nested players (names come from batting/bowling), which keeps responses small. */
export const SCORECARD_INCLUDES = 'localteam,visitorteam,venue,runs,batting.batsman,bowling.bowler,balls.score';
export const SCHEDULE_INCLUDES = 'localteam,visitorteam,venue';

export interface RateLimit {
  limit: number;
  remaining: number;
}

export interface ApiResult<T> {
  data: T;
  rateLimit: RateLimit | null;
}

export class SportmonksError extends Error {
  constructor(
    message: string,
    readonly status: number | null,
  ) {
    super(message);
    this.name = 'SportmonksError';
  }
}

export interface SportmonksClient {
  livescores(): Promise<ApiResult<SmFixture[]>>;
  fixtures(leagueId: number, from: string, to: string): Promise<ApiResult<SmFixture[]>>;
  fixture(id: number): Promise<ApiResult<SmFixture>>;
}

function readRateLimit(headers: Headers): RateLimit | null {
  const limit = Number(headers.get('x-ratelimit-limit'));
  const remaining = Number(headers.get('x-ratelimit-remaining'));
  return Number.isFinite(limit) && Number.isFinite(remaining) && headers.has('x-ratelimit-limit') ? { limit, remaining } : null;
}

export function createSportmonksClient(opts: { token: string; fetch?: typeof fetch; baseUrl?: string }): SportmonksClient {
  const doFetch = opts.fetch ?? fetch;
  const baseUrl = opts.baseUrl ?? BASE_URL;

  async function get<T>(path: string, params: Record<string, string>, schema: z.ZodType<T>): Promise<ApiResult<T>> {
    const url = new URL(path, baseUrl);
    for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
    url.searchParams.set('api_token', opts.token);

    let res: Response;
    try {
      res = await doFetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS), headers: { accept: 'application/json' } });
    } catch (err) {
      const reason = err instanceof Error && err.name === 'TimeoutError' ? 'timed out' : 'network error';
      throw new SportmonksError(`GET ${path}: ${reason}`, null);
    }
    const rateLimit = readRateLimit(res.headers);
    if (!res.ok) {
      const reason =
        res.status === 429 ? 'rate limit reached' : res.status === 401 ? 'invalid API token' : res.status === 403 ? 'not included in the plan' : `HTTP ${res.status}`;
      throw new SportmonksError(`GET ${path}: ${reason}`, res.status);
    }
    const body = (await res.json().catch(() => null)) as { data?: unknown } | null;
    const parsed = schema.safeParse(body?.data);
    if (!parsed.success) {
      const where = parsed.error.issues[0]?.path.join('.') ?? '';
      throw new SportmonksError(`GET ${path}: unexpected response shape (${where})`, res.status);
    }
    return { data: parsed.data, rateLimit };
  }

  return {
    livescores: () => get('livescores', { include: SCORECARD_INCLUDES }, z.array(FixtureSchema)),
    fixtures: (leagueId, from, to) =>
      get(
        'fixtures',
        { 'filter[league_id]': String(leagueId), 'filter[starts_between]': `${from},${to}`, include: SCHEDULE_INCLUDES, sort: 'starting_at' },
        z.array(FixtureSchema),
      ),
    fixture: (id) => get(`fixtures/${id}`, { include: SCORECARD_INCLUDES }, FixtureSchema),
  };
}
