import { createContext, useContext, useState, type ReactNode } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FIELD_LABELS, type ServerMessage, type TeamDTO } from '@ipl/shared';
import { playChime } from '../lib/sound';
import { prependNotification, qk } from '../lib/queries';
import { useToast } from '../components/Toasts';
import { useSocket, type SocketStatus } from './useSocket';

interface RealtimeState {
  status: SocketStatus;
  missedWhileAway: number;
  dismissAway: () => void;
}

const RealtimeContext = createContext<RealtimeState>({ status: 'closed', missedWhileAway: 0, dismissAway: () => {} });
export const useRealtime = () => useContext(RealtimeContext);

/**
 * The logged-in user's live connection (/ws). Routes each server message into the query cache,
 * so every component updates without refetching:
 *  - hello        → "while you were away" banner
 *  - notification → notifications panel + toast + chime
 *  - team         → team cards refresh live (for everyone, followed or not)
 */
export function RealtimeProvider({ children }: { children: ReactNode }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [missedWhileAway, setMissed] = useState(0);
  const [greeted, setGreeted] = useState(false);

  const status = useSocket<ServerMessage>(
    '/ws',
    (msg) => {
      switch (msg.type) {
        case 'hello':
          // Only the first hello of this page load drives the banner (reconnects don't re-show it).
          if (!greeted) {
            setMissed(msg.missedWhileAway);
            setGreeted(true);
          }
          break;
        case 'notification': {
          const n = msg.notification;
          prependNotification(qc, n);
          const [first] = n.changes;
          toast({
            team: n.teamShort,
            title: n.changes.length === 1 ? `${n.teamShort}: ${FIELD_LABELS[first!.field]} updated` : `${n.teamShort}: ${n.changes.length} fields updated`,
            body: n.changes.map((c) => `${FIELD_LABELS[c.field]}: ${c.value}`).join(' · '),
          });
          playChime();
          break;
        }
        case 'team':
          qc.setQueryData<TeamDTO[]>(qk.teams, (teams) => teams?.map((t) => (t.id === msg.team.id ? msg.team : t)));
          break;
      }
    },
    {
      // After a reconnect, refetch once to pick up anything pushed while the socket was down.
      onOpen: () => {
        if (greeted) {
          void qc.invalidateQueries({ queryKey: qk.notifications });
          void qc.invalidateQueries({ queryKey: qk.teams });
        }
      },
      // 4001 = logged out (e.g. in another tab), 1008/401 = session gone: stop and re-check auth.
      onClose: (ev) => {
        if (ev.code === 4001) {
          void qc.invalidateQueries({ queryKey: qk.me });
          return true;
        }
        void qc.invalidateQueries({ queryKey: qk.me });
      },
    },
  );

  return (
    <RealtimeContext.Provider value={{ status, missedWhileAway, dismissAway: () => setMissed(0) }}>
      {children}
    </RealtimeContext.Provider>
  );
}
