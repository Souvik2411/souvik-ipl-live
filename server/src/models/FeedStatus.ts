import { Schema, model } from 'mongoose';

/** Health of the live score feed, written by the poller and shown in the admin console. */
const feedStatusSchema = new Schema(
  {
    _id: { type: String, required: true }, // feed name, e.g. "bbl"
    owner: { type: String, default: null },
    lastPollAt: { type: Date, default: null },
    lastSuccessAt: { type: Date, default: null },
    lastError: { type: String, default: null },
    rateLimit: { type: { limit: Number, remaining: Number }, default: null, _id: false },
    tracking: { type: [String], default: [] },
    nextPollAt: { type: Date, default: null },
  },
  { timestamps: true, versionKey: false },
);

export const FeedStatusModel = model('FeedStatus', feedStatusSchema);
