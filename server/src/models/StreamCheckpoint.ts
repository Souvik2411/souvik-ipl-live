import { Schema, model } from 'mongoose';

/**
 * Last processed change-stream resume token, per stream.
 * On restart the watcher resumes from here, so DB edits made while the server was down still notify.
 */
const streamCheckpointSchema = new Schema(
  {
    _id: { type: String, required: true }, // stream name, e.g. "teams"
    resumeToken: { type: Schema.Types.Mixed, required: true },
  },
  { timestamps: true },
);

export const StreamCheckpointModel = model('StreamCheckpoint', streamCheckpointSchema);
