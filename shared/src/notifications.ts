import { z } from 'zod';
import { NOTIFIABLE_FIELDS, type NotifiableField, type TeamDTO, type TeamShort } from './teams';

// ---------- Subscriptions ----------

/** Empty array = "Everything". Duplicates are removed; order follows NOTIFIABLE_FIELDS. */
export const subscriptionFieldsSchema = z
  .array(z.enum(NOTIFIABLE_FIELDS))
  .max(NOTIFIABLE_FIELDS.length)
  .transform((fields) => NOTIFIABLE_FIELDS.filter((f) => fields.includes(f)));

export const followSchema = z.object({ fields: subscriptionFieldsSchema.default([]) });
export type FollowInput = z.input<typeof followSchema>;

export const unfollowQuerySchema = z.object({
  /** User's choice in the unfollow dialog: also delete this team's past notifications? */
  removeNotifications: z.enum(['true', 'false']).default('false').transform((v) => v === 'true'),
});

export interface SubscriptionDTO {
  teamId: string;
  teamShort: TeamShort;
  /** Empty = everything. */
  fields: NotifiableField[];
  createdAt: string;
}

// ---------- Notifications ----------

export interface FieldChange {
  field: NotifiableField;
  value: string | number;
  /** Value before the change (absent on notifications created before this was recorded). */
  from?: string | number;
}

export interface NotificationDTO {
  id: string;
  teamId: string;
  teamShort: TeamShort;
  teamName: string;
  /** Fan-style headline, e.g. "👑 CSK have a new captain!" */
  headline: string;
  /** One or two friendly sentences under the headline. */
  message: string;
  /** All fields changed by ONE database update. */
  changes: FieldChange[];
  read: boolean;
  createdAt: string;
}

export const notificationListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(30),
  /** Cursor for pagination: return notifications created before this ISO timestamp. */
  before: z.iso.datetime().optional(),
});

export interface TeamNotificationCount {
  total: number;
  unread: number;
}

export interface NotificationPage {
  items: NotificationDTO[];
  unreadCount: number;
  nextCursor: string | null;
  /** Per-team counts (keyed by teamId). Only on the first page. */
  byTeam?: Record<string, TeamNotificationCount>;
}

// ---------- Admin ----------

const str = z.string().trim().min(2).max(60);
const count = z.number().int().min(0).max(999);

/** Partial update of notifiable fields. Unknown keys are rejected (no mass assignment). */
export const adminTeamUpdateSchema = z
  .strictObject({
    captain: str,
    headCoach: str,
    homeGround: str,
    titles: count,
    wins: count,
    losses: count,
    points: count,
  })
  .partial()
  .refine((v) => Object.keys(v).length > 0, 'Change at least one field');
export type AdminTeamUpdate = z.infer<typeof adminTeamUpdateSchema>;

export interface AdminTeamDTO extends TeamDTO {
  followerCount: number;
}

// ---------- WebSocket messages (server -> client) ----------

export type ServerMessage =
  | { type: 'hello'; unreadCount: number; missedWhileAway: number }
  | { type: 'notification'; notification: NotificationDTO }
  | { type: 'team'; team: TeamDTO };
