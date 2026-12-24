import { Schema, model } from 'mongoose';

/**
 * A short-lived lock so that only ONE server instance does a job (e.g. polling the score provider).
 * The holder renews it while working; if it dies, the lease expires and another instance takes over.
 */
const leaseSchema = new Schema(
  {
    _id: { type: String, required: true }, // job name, e.g. "bbl-poller"
    owner: { type: String, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false },
);

export const LeaseModel = model('Lease', leaseSchema);
