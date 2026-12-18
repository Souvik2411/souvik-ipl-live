import { Router } from 'express';
import { isValidObjectId } from 'mongoose';
import { notificationListQuerySchema, type NotificationPage } from '@ipl/shared';
import { HttpError } from '../lib/http-error';
import { toNotificationDTO } from '../lib/serialize';
import { currentUser, requireAuth } from '../middleware/auth';
import { NotificationModel } from '../models';

export const notificationsRouter = Router();
notificationsRouter.use(requireAuth);

/** Newest first, cursor-paginated. Includes everything stored while the user was offline. */
notificationsRouter.get('/', async (req, res) => {
  const user = currentUser(req);
  const { limit, before } = notificationListQuerySchema.parse(req.query);

  const filter = { userId: user._id, ...(before ? { createdAt: { $lt: new Date(before) } } : {}) };
  const [docs, unreadCount, perTeam] = await Promise.all([
    NotificationModel.find(filter).sort({ createdAt: -1, _id: -1 }).limit(limit + 1).lean(),
    NotificationModel.countDocuments({ userId: user._id, read: false }),
    before
      ? Promise.resolve(null)
      : NotificationModel.aggregate<{ _id: unknown; total: number; unread: number }>([
          { $match: { userId: user._id } },
          { $group: { _id: '$teamId', total: { $sum: 1 }, unread: { $sum: { $cond: ['$read', 0, 1] } } } },
        ]),
  ]);

  const hasMore = docs.length > limit;
  const items = docs.slice(0, limit).map(toNotificationDTO);
  const page: NotificationPage = { items, unreadCount, nextCursor: hasMore ? items.at(-1)!.createdAt : null };
  if (perTeam) page.byTeam = Object.fromEntries(perTeam.map((t) => [String(t._id), { total: t.total, unread: t.unread }]));
  res.json(page);
});

notificationsRouter.post('/read-all', async (req, res) => {
  const user = currentUser(req);
  const { modifiedCount } = await NotificationModel.updateMany({ userId: user._id, read: false }, { $set: { read: true } });
  res.json({ updated: modifiedCount, unreadCount: 0 });
});

notificationsRouter.post('/:id/read', async (req, res) => {
  const user = currentUser(req);
  if (!isValidObjectId(req.params.id)) throw HttpError.badRequest('Invalid notification id', 'BAD_ID');

  // Scoped by userId: a user can never touch someone else's notification (no IDOR).
  const n = await NotificationModel.findOneAndUpdate(
    { _id: req.params.id, userId: user._id },
    { $set: { read: true } },
    { returnDocument: 'after' },
  ).lean();
  if (!n) throw HttpError.notFound('Notification not found');

  const unreadCount = await NotificationModel.countDocuments({ userId: user._id, read: false });
  res.json({ notification: toNotificationDTO(n), unreadCount });
});
