import { useEffect, useRef, useState } from 'react';

export type SocketStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

const wsUrl = (path: string) => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${path}`;

/**
 * A WebSocket that reconnects by itself with exponential backoff (1s → 15s, with jitter),
 * and reconnects straight away when the tab becomes visible or the network comes back.
 */
export function useSocket<T>(
  path: string,
  onMessage: (msg: T) => void,
  opts: { enabled?: boolean; onOpen?: () => void; onClose?: (ev: CloseEvent) => boolean | void } = {},
): SocketStatus {
  const { enabled = true } = opts;
  const [status, setStatus] = useState<SocketStatus>('connecting');
  // Keep the latest callbacks without reconnecting when they change.
  const handlers = useRef({ onMessage, ...opts });
  handlers.current = { onMessage, ...opts };

  useEffect(() => {
    if (!enabled) return;
    let ws: WebSocket | undefined;
    let retry = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let disposed = false;

    const connect = () => {
      clearTimeout(timer);
      if (disposed) return;
      ws = new WebSocket(wsUrl(path));
      ws.onopen = () => {
        retry = 0;
        setStatus('open');
        handlers.current.onOpen?.();
      };
      ws.onmessage = (ev) => {
        try {
          handlers.current.onMessage(JSON.parse(ev.data as string) as T);
        } catch {
          /* ignore malformed frames */
        }
      };
      ws.onclose = (ev) => {
        if (disposed) return;
        // Returning true from onClose means "don't reconnect" (e.g. logged out elsewhere).
        if (handlers.current.onClose?.(ev) === true) {
          setStatus('closed');
          return;
        }
        setStatus('reconnecting');
        const delay = Math.min(15_000, 1000 * 2 ** retry++) * (0.8 + Math.random() * 0.4);
        timer = setTimeout(connect, delay);
      };
    };

    const reconnectNow = () => {
      if (document.visibilityState === 'visible' && ws && ws.readyState === WebSocket.CLOSED) {
        retry = 0;
        connect();
      }
    };

    connect();
    document.addEventListener('visibilitychange', reconnectNow);
    window.addEventListener('online', reconnectNow);
    return () => {
      disposed = true;
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', reconnectNow);
      window.removeEventListener('online', reconnectNow);
      ws?.close();
    };
  }, [path, enabled]);

  return enabled ? status : 'closed';
}
