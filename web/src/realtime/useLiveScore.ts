import { useRef, useState } from 'react';
import type { ScoreBoard, ScoreMessage } from '@ipl/shared';
import { useSocket, type SocketStatus } from './useSocket';

/**
 * Subscribes to the public /ws/score feed. The first message after every (re)connect is a snapshot
 * of the current board. Its events already happened, so they must not be animated: for each match
 * we remember the event number we first saw, and only later events get the FOUR / SIX / WICKET burst.
 */
export function useLiveScore(): { board: ScoreBoard | undefined; status: SocketStatus; snapshotSeqs: Record<string, number> } {
  const [board, setBoard] = useState<ScoreBoard | undefined>(undefined);
  const [snapshotSeqs, setSnapshotSeqs] = useState<Record<string, number>>({});
  const expectingSnapshot = useRef(true);
  const known = useRef<Record<string, number>>({});

  const status = useSocket<ScoreMessage>(
    '/ws/score',
    (msg) => {
      if (msg.type !== 'board') return;
      if (expectingSnapshot.current) {
        expectingSnapshot.current = false;
        known.current = {};
      }
      // A match seen for the first time (snapshot, or a second match starting) starts from "already seen".
      let changed = false;
      for (const m of msg.board.matches) {
        if (!(m.id in known.current)) {
          known.current[m.id] = m.lastEvent?.seq ?? 0;
          changed = true;
        }
      }
      if (changed) setSnapshotSeqs({ ...known.current });
      setBoard(msg.board);
    },
    { onOpen: () => (expectingSnapshot.current = true) },
  );

  return { board, status, snapshotSeqs };
}
