import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, WebSocket } from 'ws';
import type { ScoreMessage } from '@ipl/shared';
import { logger } from '../lib/logger';

const HEARTBEAT_MS = 30_000;
const MAX_CLIENTS = 1_000;

interface LiveSocket extends WebSocket {
  isAlive?: boolean;
}

/**
 * Public live-score feed at /ws/score. Scores are public information and no cookie is used,
 * so there is no session to hijack; the protections here are a connection cap, a tiny max
 * payload (clients never send data) and heartbeats to drop dead connections.
 */
export class ScoreHub {
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  private readonly clients = new Set<LiveSocket>();
  private readonly heartbeat: NodeJS.Timeout;

  constructor(private readonly snapshot: () => Promise<ScoreMessage>) {
    this.heartbeat = setInterval(() => {
      for (const ws of this.clients) {
        if (ws.isAlive === false) {
          ws.terminate();
          continue;
        }
        ws.isAlive = false;
        ws.ping();
      }
    }, HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer) {
    if (this.clients.size >= MAX_CLIENTS) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }
    this.wss.handleUpgrade(req, socket, head, (ws: LiveSocket) => {
      ws.isAlive = true;
      ws.on('pong', () => (ws.isAlive = true));
      ws.on('close', () => this.clients.delete(ws));
      ws.on('error', (err) => logger.debug({ err }, 'Score socket error'));
      this.clients.add(ws);
      // New viewers immediately get the current scorecard, not a blank card until the next ball.
      this.snapshot()
        .then((msg) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(msg)))
        .catch((err) => logger.warn({ err }, 'Could not send score snapshot'));
    });
  }

  broadcast(message: ScoreMessage) {
    const payload = JSON.stringify(message);
    for (const ws of this.clients) if (ws.readyState === WebSocket.OPEN) ws.send(payload);
  }

  close() {
    clearInterval(this.heartbeat);
    for (const ws of this.clients) ws.close(1001, 'Server shutting down');
    this.clients.clear();
    this.wss.close();
  }
}
