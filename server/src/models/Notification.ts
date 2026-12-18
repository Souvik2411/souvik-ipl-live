import { Schema, model, type InferSchemaType } from 'mongoose';
import { NOTIFIABLE_FIELDS } from '@ipl/shared';

const changeSchema = new Schema(
  {
    field: { type: String, enum: NOTIFIABLE_FIELDS, required: true },
    value: { type: Schema.Types.Mixed, required: true },
    from: { type: Schema.Types.Mixed },
  },
  { _id: false },
);

const notificationSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    teamId: { type: Schema.Types.ObjectId, ref: 'Team', required: true },
    // Snapshot of the team's identity at the time, so old notifications still read correctly.
    teamShort: { type: String, required: true },
    teamName: { type: String, required: true },
    /** Friendly wording, written once at creation (older documents get it on read). */
    headline: { type: String },
    message: { type: String },
    /** Every changed field from ONE database update, grouped into one notification. */
    changes: { type: [changeSchema], required: true },
    read: { type: Boolean, default: false, required: true },
    /**
     * Id of the change-stream event that produced this notification.
     * With the unique index below, replaying an event (e.g. after a restart) cannot create duplicates.
     */
    eventId: { type: String, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

notificationSchema.index({ userId: 1, eventId: 1 }, { unique: true });
notificationSchema.index({ userId: 1, createdAt: -1 });
notificationSchema.index({ userId: 1, read: 1 });

export type Notification = InferSchemaType<typeof notificationSchema>;
export const NotificationModel = model('Notification', notificationSchema);
