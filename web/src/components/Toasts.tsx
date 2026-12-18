import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import { TeamBadge } from './TeamBadge';

export interface Toast {
  id: number;
  title: string;
  body?: ReactNode;
  team?: string;
  tone?: 'info' | 'success' | 'error';
}

const ToastContext = createContext<(t: Omit<Toast, 'id'>) => void>(() => {});
export const useToast = () => useContext(ToastContext);

const DURATION_MS = 5500;

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toasts, setToasts] = useState<Toast[]>([]);
  const nextId = useRef(1);

  const dismiss = useCallback((id: number) => setToasts((ts) => ts.filter((t) => t.id !== id)), []);
  const push = useCallback(
    (t: Omit<Toast, 'id'>) => {
      const id = nextId.current++;
      setToasts((ts) => [...ts.slice(-3), { ...t, id }]); // at most 4 on screen
      setTimeout(() => dismiss(id), DURATION_MS);
    },
    [dismiss],
  );
  const value = useMemo(() => push, [push]);

  return (
    <ToastContext.Provider value={value}>
      {children}
      {/* Screen readers announce new toasts politely, without stealing focus. */}
      <div aria-live="polite" className="pointer-events-none fixed right-4 bottom-4 z-50 flex w-[min(360px,calc(100vw-2rem))] flex-col gap-2">
        {toasts.map((t) => (
          <div
            key={t.id}
            role="status"
            className={`animate-slide-in pointer-events-auto flex items-start gap-3 rounded-xl border bg-white p-3 shadow-lg ${
              t.tone === 'error' ? 'border-red-200' : 'border-line'
            }`}
          >
            {t.team && <TeamBadge short={t.team} size="sm" />}
            <div className="min-w-0 flex-1">
              <p className={`text-sm font-bold ${t.tone === 'error' ? 'text-red-700' : 'text-ink'}`}>{t.title}</p>
              {t.body && <div className="mt-0.5 text-sm text-ink-2">{t.body}</div>}
            </div>
            <button
              onClick={() => dismiss(t.id)}
              className="rounded p-1 text-ink-3 hover:bg-canvas hover:text-ink"
              aria-label="Dismiss notification"
            >
              ✕
            </button>
          </div>
        ))}
      </div>
    </ToastContext.Provider>
  );
}
