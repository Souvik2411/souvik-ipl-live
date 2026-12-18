import { Schema, model } from 'mongoose';

/**
 * Last-known notifiable values of each team, as seen by the notification engine.
 *
 * Why: tools like Compass save edits as a full-document *replace*, and a replace event carries no
 * "what changed" information. MongoDB can provide pre-images, but enabling them needs admin rights
 * that the app's least-privilege DB user deliberately doesn't have. Diffing against this snapshot
 * gives exact per-field changes for updates AND replaces, from any source.
 */
const teamSnapshotSchema = new Schema(
  {
    _id: { type: Schema.Types.ObjectId, required: true }, // = team _id
    values: { type: Schema.Types.Mixed, required: true, default: {} },
  },
  { timestamps: true, minimize: false },
);

export const TeamSnapshotModel = model('TeamSnapshot', teamSnapshotSchema);
