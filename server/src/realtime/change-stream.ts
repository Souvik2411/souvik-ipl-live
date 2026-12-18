import mongoose from 'mongoose';
import type { ChangeStream, ChangeStreamDocument, Collection, Document, ResumeToken, Timestamp } from 'mongodb';
import { logger } from '../lib/logger';
import { StreamCheckpointModel } from '../models';

const RETRY_MIN_MS = 1_000;
const RETRY_MAX_MS = 30_000;

export interface WatcherHandle {
  /** Resolves once the stream's start point is fixed: later changes are guaranteed to be seen. */
  ready: Promise<void>;
  stop(): Promise<void>;
}

export interface WatchOptions {
  /** Name used in logs and as the checkpoint id. */
  name: string;
  collection: () => Collection<Document>;
  pipeline?: Document[];
  /** Persist resume tokens so events that happen while we're down are processed after restart. */
  durable: boolean;
  /** Called before the stream opens on every (re)start, e.g. to send a fresh snapshot. */
  onStart?: () => Promise<void>;
  onEvent: (event: ChangeStreamDocument<Document>) => Promise<void>;
}

async function currentOperationTime(): Promise<Timestamp> {
  const res = await mongoose.connection.db!.command({ ping: 1 });
  return res.operationTime as Timestamp;
}

/**
 * Runs a change stream forever: resumes from the saved token (if durable), processes events one at a
 * time in order, and reconnects with exponential backoff on errors.
 */
export function watchCollection(opts: WatchOptions): WatcherHandle {
  let stopped = false;
  let stream: ChangeStream | undefined;
  let markReady!: () => void;
  const ready = new Promise<void>((resolve) => (markReady = resolve));
  const log = logger.child({ stream: opts.name });

  const run = async () => {
    let delay = RETRY_MIN_MS;
    while (!stopped) {
      try {
        await opts.onStart?.();
        const checkpoint = opts.durable ? await StreamCheckpointModel.findById(opts.name).lean() : null;
        const resumeAfter = checkpoint?.resumeToken as ResumeToken | undefined;

        stream = opts.collection().watch(opts.pipeline ?? [], {
          fullDocument: 'updateLookup',
          // Resume exactly where we left off, or start "now", pinned to a cluster time so nothing
          // slips through between opening the stream and the first read.
          ...(resumeAfter ? { resumeAfter } : { startAtOperationTime: await currentOperationTime() }),
        });
        log.info({ resumed: Boolean(resumeAfter) }, 'Change stream open');
        markReady();
        delay = RETRY_MIN_MS;

        for await (const event of stream) {
          await opts.onEvent(event);
          if (opts.durable) {
            await StreamCheckpointModel.updateOne({ _id: opts.name }, { $set: { resumeToken: event._id } }, { upsert: true });
          }
        }
      } catch (err) {
        if (stopped) break;
        const code = (err as { codeName?: string }).codeName;
        if (code === 'ChangeStreamHistoryLost' || code === 'InvalidResumeToken') {
          // Token is older than the oplog window: start fresh instead of crash-looping.
          log.warn({ code }, 'Resume token unusable, restarting from now');
          await StreamCheckpointModel.deleteOne({ _id: opts.name });
        } else {
          log.error({ err, retryInMs: delay }, 'Change stream failed, retrying');
        }
        await new Promise((r) => setTimeout(r, delay));
        delay = Math.min(delay * 2, RETRY_MAX_MS);
      } finally {
        await stream?.close().catch(() => undefined);
      }
    }
  };

  void run();

  return {
    ready,
    async stop() {
      stopped = true;
      await stream?.close().catch(() => undefined);
    },
  };
}
