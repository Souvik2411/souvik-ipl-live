import { useRef, useState } from 'react';
import type { MatchDTO, ScoreMessage } from '@ipl/shared';
import { useSocket, type SocketStatus } from './useSocket';

/**
 * Subscribes to the public /ws/score feed. The first message after every (re)connect is a
 * snapshot of the current state; its `lastEvent` already happened, so it must not be animated.
 */
export function useLiveScore(): { match: MatchDTO | null | undefined; status: SocketStatus; snapshotSeq: number } {
  const [match, setMatch] = useState<MatchDTO | null | undefined>(undefined);
  const [snapshotSeq, setSnapshotSeq] = useState(0);
  const expectingSnapshot = useRef(true);

  const status = useSocket<ScoreMessage>(
    '/ws/score',
    (msg) => {
      if (expectingSnapshot.current) {
        expectingSnapshot.current = false;
        setSnapshotSeq(msg.match?.lastEvent?.seq ?? 0);
      }
      setMatch(msg.match);
    },
    { onOpen: () => (expectingSnapshot.current = true) },
  );

  return { match, status, snapshotSeq };
}
