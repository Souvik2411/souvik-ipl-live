import type { ScoreMessage, ScoreSource } from '@ipl/shared';
import { bblCollection } from '../bbl/store';
import { matchCollection } from '../simulator/match-store';
import { watchCollection, type WatcherHandle } from './change-stream';
import { currentBoard } from './score-board';

/** Several fixtures can be written in one poll: coalesce them into a single broadcast. */
const COALESCE_MS = 100;

export async function currentScore(source: ScoreSource): Promise<ScoreMessage> {
  return { type: 'board', board: await currentBoard(source) };
}

/**
 * Watches the source's collection (`matches` for the simulator, `bbl_matches` for BBL) and pushes the scoreboard to /ws/score viewers on every change,
 * whoever made it (simulator, BBL poller, or a manual edit in mongosh).
 * Not durable on purpose: a live score only needs the latest state, which new viewers get on connect.
 */
export function startScoreStream(scoreHub: { broadcast(msg: ScoreMessage): void }, source: ScoreSource): WatcherHandle {
  let timer: NodeJS.Timeout | undefined;
  const push = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
      currentScore(source)
        .then((msg) => scoreHub.broadcast(msg))
        .catch(() => undefined); // the next change (or reconnect snapshot) will catch viewers up
    }, COALESCE_MS);
  };

  const handle = watchCollection({
    name: source === 'bbl' ? 'bbl_matches' : 'matches',
    collection: () => (source === 'bbl' ? bblCollection() : matchCollection()) as never,
    durable: false,
    onEvent: async () => push(),
  });
  return {
    ready: handle.ready,
    async stop() {
      clearTimeout(timer);
      await handle.stop();
    },
  };
}
