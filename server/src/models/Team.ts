import { Schema, model, type InferSchemaType, type HydratedDocument } from 'mongoose';
import { TEAM_SHORTS } from '@ipl/shared';

const nonNegativeInt = {
  type: Number,
  required: true,
  min: 0,
  validate: { validator: Number.isInteger, message: '{PATH} must be a whole number' },
} as const;

const teamSchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    short: { type: String, required: true, unique: true, enum: TEAM_SHORTS },
    captain: { type: String, required: true, trim: true },
    headCoach: { type: String, required: true, trim: true },
    homeGround: { type: String, required: true, trim: true },
    titles: nonNegativeInt,
    wins: nonNegativeInt,
    losses: nonNegativeInt,
    points: nonNegativeInt,
  },
  // updatedAt is bookkeeping: the notification engine ignores it (it only looks at notifiable fields).
  { timestamps: true },
);

export type Team = InferSchemaType<typeof teamSchema>;
export type TeamDoc = HydratedDocument<Team>;
export const TeamModel = model('Team', teamSchema);
