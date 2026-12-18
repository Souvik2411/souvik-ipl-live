import type { Document } from 'mongodb';
import type { ScoreMessage } from '@ipl/shared';
import { toMatchDTO, type MatchState } from '../simulator/match-sim';
import { getLiveMatch, matchCollection } from '../simulator/match-store';
import { watchCollection, type WatcherHandle } from './change-stream';

export async function currentScore(): Promise<ScoreMessage> {
  const match = await getLiveMatch();
  return { type: 'score', match: match ? toMatchDTO(match) : null };
}

/**
 * Watches the `matches` collection and pushes every change to /ws/score viewers.
 * Not durable on purpose: a live score only needs the latest state, which new viewers get on connect.
 */
export function startScoreStream(scoreHub: { broadcast(msg: ScoreMessage): void }): WatcherHandle {
  return watchCollection({
    name: 'matches',
    collection: () => matchCollection() as never,
    durable: false,
    onEvent: async (event) => {
      if (event.operationType === 'delete') {
        scoreHub.broadcast({ type: 'score', match: null });
        return;
      }
      // Replace events (the simulator) carry the exact document; updates (e.g. mongosh) are looked up.
      const doc = 'fullDocument' in event ? (event.fullDocument as Document | undefined) : undefined;
      if (doc) scoreHub.broadcast({ type: 'score', match: toMatchDTO(doc as MatchState) });
    },
  });
}
