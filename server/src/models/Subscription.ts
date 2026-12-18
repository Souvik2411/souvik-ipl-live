import { Schema, model, type InferSchemaType } from 'mongoose';
import { NOTIFIABLE_FIELDS } from '@ipl/shared';

const subscriptionSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    teamId: { type: Schema.Types.ObjectId, ref: 'Team', required: true },
    /**
     * Field-level filter. Empty array = "Everything".
     * Otherwise only changes to these fields notify the user.
     */
    fields: { type: [{ type: String, enum: NOTIFIABLE_FIELDS }], default: [] },
  },
  { timestamps: true },
);

// A user follows a team at most once.
subscriptionSchema.index({ userId: 1, teamId: 1 }, { unique: true });
// Fan-out query: "who follows this team?" runs on every team change.
subscriptionSchema.index({ teamId: 1 });

export type Subscription = InferSchemaType<typeof subscriptionSchema>;
export const SubscriptionModel = model('Subscription', subscriptionSchema);
