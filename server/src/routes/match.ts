import { Router } from 'express';
import {
  matchSettingsSchema,
  startMatchSchema,
  type MatchSettingsInput,
  type StartMatchInput,
} from '@ipl/shared';
import { env } from '../config/env';
import { HttpError } from '../lib/http-error';
import { logger } from '../lib/logger';
import { requireAdmin, requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { newMatch, toMatchDTO } from '../simulator/match-sim';
import { LIVE_MATCH_ID, getLiveMatch, matchCollection } from '../simulator/match-store';
import { currentBoard } from '../realtime/score-board';

/** Public: current scoreboard (initial load / fallback; live updates come over /ws/score). */
export const matchRouter = Router();
matchRouter.get('/', async (_req, res) => {
  res.json({ board: await currentBoard(env.SCORE_SOURCE) });
});

/**
 * Admin match controls. Every write bumps `seq`, so a simulator tick based on the old state
 * fails its optimistic-concurrency check instead of overwriting the admin's action.
 */
export const adminMatchRouter = Router();
adminMatchRouter.use(requireAuth, requireAdmin);
// Real matches can't be started or paused: these controls only exist for the simulator.
adminMatchRouter.use((_req, _res, next) => {
  if (env.SCORE_SOURCE !== 'simulator') throw HttpError.conflict('Match controls are only available with the simulator', 'SIMULATOR_OFF');
  next();
});

async function respond(res: import('express').Response) {
  const match = await getLiveMatch();
  res.json({ match: match ? toMatchDTO(match) : null });
}

adminMatchRouter.post('/start', validateBody(startMatchSchema), async (req, res) => {
  const { home, away } = req.body as StartMatchInput;
  const current = await getLiveMatch();
  const next = newMatch(home, away, Math.random, {
    speed: current?.speed,
    autoRestart: current?.autoRestart,
    seq: current?.seq ?? 0,
  });
  await matchCollection().replaceOne({ _id: LIVE_MATCH_ID }, next, { upsert: true });
  logger.info({ home, away }, 'Admin started a match');
  await respond(res);
});

adminMatchRouter.post('/pause', async (_req, res) => {
  const { modifiedCount } = await matchCollection().updateOne(
    { _id: LIVE_MATCH_ID, status: { $in: ['live', 'innings_break'] } },
    [{ $set: { pausedFrom: '$status', status: 'paused', seq: { $add: ['$seq', 1] } } }],
  );
  if (!modifiedCount) throw HttpError.conflict('There is no running match to pause', 'NOT_RUNNING');
  await respond(res);
});

adminMatchRouter.post('/resume', async (_req, res) => {
  const { modifiedCount } = await matchCollection().updateOne(
    { _id: LIVE_MATCH_ID, status: 'paused' },
    [{ $set: { status: { $ifNull: ['$pausedFrom', 'live'] }, pausedFrom: null, seq: { $add: ['$seq', 1] } } }],
  );
  if (!modifiedCount) throw HttpError.conflict('The match is not paused', 'NOT_PAUSED');
  await respond(res);
});

adminMatchRouter.patch('/settings', validateBody(matchSettingsSchema), async (req, res) => {
  const settings = req.body as MatchSettingsInput;
  const { matchedCount } = await matchCollection().updateOne(
    { _id: LIVE_MATCH_ID },
    { $set: settings, $inc: { seq: 1 } },
  );
  if (!matchedCount) throw HttpError.notFound('No match yet');
  await respond(res);
});
