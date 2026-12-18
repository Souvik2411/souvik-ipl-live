import type { ServerMessage } from '@ipl/shared';
import { toNotificationDTO } from '../lib/serialize';
import { NotificationModel } from '../models';
import { watchCollection, type WatcherHandle } from './change-stream';

/** What the relay needs from the WebSocket layer. */
export interface UserPusher {
  sendToUser(userId: string, message: ServerMessage): void;
}

/**
 * Delivers every newly saved notification to its user's open sockets ON THIS SERVER.
 *
 * Saving and delivering are separate on purpose. The team-change engine may run on several
 * server instances at once (scaling out, or a laptop and the cloud sharing one database), and
 * only one of them gets to insert a given notification. If that instance also pushed it, users
 * connected to the other instances would never see it live. Instead every instance watches
 * inserts and pushes to whoever is connected to it, so MongoDB acts as the message bus.
 *
 * Not durable: a user who was offline gets the notification from the REST API on next load,
 * and clients refetch after a reconnect.
 */
export function startNotificationRelay(pusher: UserPusher): WatcherHandle {
  return watchCollection({
    name: 'notifications',
    collection: () => NotificationModel.collection,
    pipeline: [{ $match: { operationType: 'insert' } }],
    durable: false,
    onEvent: async (event) => {
      if (event.operationType !== 'insert') return;
      const doc = event.fullDocument as Parameters<typeof toNotificationDTO>[0] & { userId: unknown };
      pusher.sendToUser(String(doc.userId), { type: 'notification', notification: toNotificationDTO(doc) });
    },
  });
}
