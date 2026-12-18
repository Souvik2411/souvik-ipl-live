import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { followSchema, unfollowQuerySchema, type SubscriptionDTO } from '@ipl/shared';
import { HttpError } from '../lib/http-error';
import { toSubscriptionDTO } from '../lib/serialize';
import { currentUser, requireAuth } from '../middleware/auth';
import { validateBody } from '../middleware/validate';
import { NotificationModel, SubscriptionModel, TeamModel } from '../models';

export const subscriptionsRouter = Router();
subscriptionsRouter.use(requireAuth);

async function findTeam(teamId: string) {
  if (!isValidObjectId(teamId)) throw HttpError.badRequest('Invalid team id', 'BAD_ID');
  const team = await TeamModel.findById(teamId, { short: 1 }).lean();
  if (!team) throw HttpError.notFound('Team not found');
  return team;
}

subscriptionsRouter.get('/', async (req, res) => {
  const user = currentUser(req);
  const subs = await SubscriptionModel.find({ userId: user._id }).sort({ createdAt: 1 }).lean();
  const teams = await TeamModel.find({ _id: { $in: subs.map((s) => s.teamId) } }, { short: 1 }).lean();
  const shortById = new Map(teams.map((t) => [String(t._id), t.short]));
  const subscriptions: SubscriptionDTO[] = subs
    .filter((s) => shortById.has(String(s.teamId)))
    .map((s) => toSubscriptionDTO(s, shortById.get(String(s.teamId))!));
  res.json({ subscriptions });
});

/**
 * Follow a team, or change which fields to be notified about. Idempotent (PUT):
 * calling it twice leaves exactly one subscription with the latest field filter.
 */
subscriptionsRouter.put('/:teamId', validateBody(followSchema), async (req, res) => {
  const user = currentUser(req);
  const team = await findTeam(String(req.params.teamId));
  const { fields } = req.body as { fields: string[] };

  const sub = await SubscriptionModel.findOneAndUpdate(
    { userId: user._id, teamId: team._id },
    { $set: { fields } },
    { upsert: true, returnDocument: 'after', runValidators: true },
  ).lean();

  res.json({ subscription: toSubscriptionDTO(sub!, team.short) });
});

/** Unfollow. The user chooses whether this team's past notifications are kept or removed. */
subscriptionsRouter.delete('/:teamId', async (req, res) => {
  const user = currentUser(req);
  const team = await findTeam(String(req.params.teamId));
  const { removeNotifications } = unfollowQuerySchema.parse(req.query);

  const { deletedCount } = await SubscriptionModel.deleteOne({ userId: user._id, teamId: team._id });
  if (deletedCount === 0) throw HttpError.notFound('You are not following this team');

  const removed = removeNotifications
    ? (await NotificationModel.deleteMany({ userId: user._id, teamId: team._id })).deletedCount
    : 0;

  res.json({ removedNotifications: removed });
});
