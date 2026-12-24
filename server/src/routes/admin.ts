import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { adminTeamUpdateSchema, type AdminTeamDTO, type AdminTeamUpdate, type FeedHealthDTO } from '@ipl/shared';
import { env } from '../config/env';
import { HttpError } from '../lib/http-error';
import { logger } from '../lib/logger';
import { byTeamOrder, toTeamDTO } from '../lib/serialize';
import { currentUser, requireAdmin, requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { FeedStatusModel, SubscriptionModel, TeamModel } from '../models';

/** The poller normally writes every 25 s, and at least every 30 min while idle. */
const FEED_STALE_MS = 35 * 60_000;

export const adminRouter = Router();
adminRouter.use(requireAuth, requireAdmin);

adminRouter.get('/teams', async (_req, res) => {
  const [teams, counts] = await Promise.all([
    TeamModel.find().lean(),
    SubscriptionModel.aggregate<{ _id: unknown; count: number }>([{ $group: { _id: '$teamId', count: { $sum: 1 } } }]),
  ]);
  const followers = new Map(counts.map((c) => [String(c._id), c.count]));
  const result: AdminTeamDTO[] = teams
    .sort(byTeamOrder)
    .map((t) => ({ ...toTeamDTO(t), followerCount: followers.get(String(t._id)) ?? 0 }));
  res.json({ teams: result });
});

/**
 * Update any notifiable fields of a team in ONE write.
 * This endpoint does not notify anyone itself: the change stream does, exactly like for edits
 * made in mongosh or Compass. One write = one event = one grouped notification per subscriber.
 */
adminRouter.patch('/teams/:id', validateBody(adminTeamUpdateSchema), async (req, res) => {
  if (!isValidObjectId(req.params.id)) throw HttpError.badRequest('Invalid team id', 'BAD_ID');
  const team = await TeamModel.findById(req.params.id);
  if (!team) throw HttpError.notFound('Team not found');

  const update = req.body as AdminTeamUpdate;
  const changed = (Object.keys(update) as (keyof AdminTeamUpdate)[]).filter((k) => team.get(k) !== update[k]);

  if (changed.length > 0) {
    team.set(Object.fromEntries(changed.map((k) => [k, update[k]])));
    await team.save(); // runs schema validation; one $set with all changed fields
    logger.info({ admin: currentUser(req).id, team: team.short, fields: changed }, 'Admin updated team');
  }

  res.json({ team: toTeamDTO(team), changed });
});

/** Health of the live score feed (admin console). */
adminRouter.get('/feed', async (_req, res) => {
  const source = env.SCORE_SOURCE;
  const status = source === 'bbl' ? await FeedStatusModel.findById('bbl').lean() : null;
  const iso = (d: Date | null | undefined) => (d ? d.toISOString() : null);
  const feed: FeedHealthDTO = {
    source,
    // The poller writes after every step; silence for a few minutes means no instance is polling.
    pollerActive: !!status?.updatedAt && Date.now() - status.updatedAt.getTime() < FEED_STALE_MS,
    lastPollAt: iso(status?.lastPollAt),
    lastSuccessAt: iso(status?.lastSuccessAt),
    lastError: status?.lastError ?? null,
    rateLimit: status?.rateLimit?.limit != null ? { limit: status.rateLimit.limit, remaining: status.rateLimit.remaining ?? 0 } : null,
    tracking: status?.tracking ?? [],
    nextPollAt: iso(status?.nextPollAt),
  };
  res.json({ feed });
});
