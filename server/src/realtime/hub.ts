import type { IncomingMessage } from 'node:http';
import type { Duplex } from 'node:stream';
import { WebSocketServer, WebSocket } from 'ws';
import type { ServerMessage } from '@ipl/shared';
import { logger } from '../lib/logger';
import { SESSION_COOKIE, readCookie, verifySession } from '../lib/session';
import { NotificationModel, UserModel } from '../models';

const HEARTBEAT_MS = 30_000;

interface LiveSocket extends WebSocket {
  isAlive?: boolean;
}

/**
 * Authenticated WebSocket hub for per-user pushes (notifications, team updates).
 * One user can have several sockets (tabs/devices); every one receives every message.
 *
 * Note: connections live in this process's memory, so this assumes one server instance.
 * Scaling out would add a pub/sub layer (e.g. Redis) between the change-stream watcher and hubs.
 */
export class Hub {
  private readonly wss = new WebSocketServer({ noServer: true, maxPayload: 4 * 1024 });
  private readonly sockets = new Map<string, Set<LiveSocket>>();
  private readonly heartbeat: NodeJS.Timeout;

  constructor(private readonly allowedOrigins: string[]) {
    // Drop connections that stopped answering pings (closed laptop, lost network...).
    this.heartbeat = setInterval(() => {
      for (const set of this.sockets.values()) {
        for (const ws of set) {
          if (ws.isAlive === false) {
            ws.terminate();
            continue;
          }
          ws.isAlive = false;
          ws.ping();
        }
      }
    }, HEARTBEAT_MS);
    this.heartbeat.unref();
  }

  /** Called from the HTTP server's 'upgrade' event for the /ws path. */
  async handleUpgrade(req: IncomingMessage, socket: Duplex, head: Buffer): Promise<void> {
    const reject = (status: string) => {
      socket.write(`HTTP/1.1 ${status}\r\nConnection: close\r\n\r\n`);
      socket.destroy();
    };

    // Cross-Site WebSocket Hijacking defence: only our own web app may open a socket.
    if (!this.isAllowedOrigin(req.headers.origin, req.headers.host)) return reject('403 Forbidden');

    // Same httpOnly session cookie as the REST API: the token never appears in a URL.
    const claims = verifySession(readCookie(req.headers.cookie, SESSION_COOKIE));
    const user = claims ? await UserModel.findById(claims.sub) : null;
    if (!user) return reject('401 Unauthorized');

    this.wss.handleUpgrade(req, socket, head, (ws) => void this.onConnection(ws as LiveSocket, user.id, user.lastActiveAt));
  }

  private isAllowedOrigin(origin: string | undefined, host: string | undefined): boolean {
    if (!origin) return false;
    if (this.allowedOrigins.includes(origin)) return true;
    try {
      return new URL(origin).host === host; // same-origin (production: web app served by this server)
    } catch {
      return false;
    }
  }

  private async onConnection(ws: LiveSocket, userId: string, lastActiveAt: Date | null | undefined) {
    ws.isAlive = true;
    ws.on('pong', () => (ws.isAlive = true));
    ws.on('message', () => {
      /* client -> server messages are not used; ignore */
    });

    const isFirstConnection = !this.sockets.get(userId)?.size;
    let set = this.sockets.get(userId);
    if (!set) this.sockets.set(userId, (set = new Set()));
    set.add(ws);

    ws.on('close', () => void this.onClose(ws, userId));
    ws.on('error', (err) => logger.warn({ err, userId }, 'WebSocket error'));

    // "While you were away": unread notifications created since the user's last app session ended.
    // Only computed for the first tab, so opening a second tab doesn't show the banner again.
    const [unreadCount, missedWhileAway] = await Promise.all([
      NotificationModel.countDocuments({ userId, read: false }),
      isFirstConnection && lastActiveAt
        ? NotificationModel.countDocuments({ userId, read: false, createdAt: { $gt: lastActiveAt } })
        : Promise.resolve(0),
    ]);
    this.send(ws, { type: 'hello', unreadCount, missedWhileAway });
    logger.debug({ userId, sockets: set.size }, 'WebSocket connected');
  }

  private async onClose(ws: LiveSocket, userId: string) {
    const set = this.sockets.get(userId);
    set?.delete(ws);
    if (set && set.size === 0) {
      this.sockets.delete(userId);
      // Last tab closed: the user is now "away".
      await UserModel.updateOne({ _id: userId }, { $set: { lastActiveAt: new Date() } }).catch((err) =>
        logger.warn({ err, userId }, 'Could not record lastActiveAt'),
      );
    }
  }

  private send(ws: WebSocket, message: ServerMessage) {
    if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(message));
  }

  sendToUser(userId: string, message: ServerMessage) {
    const set = this.sockets.get(userId);
    if (!set) return;
    const payload = JSON.stringify(message);
    for (const ws of set) if (ws.readyState === WebSocket.OPEN) ws.send(payload);
  }

  broadcast(message: ServerMessage) {
    const payload = JSON.stringify(message);
    for (const set of this.sockets.values()) {
      for (const ws of set) if (ws.readyState === WebSocket.OPEN) ws.send(payload);
    }
  }

  isOnline(userId: string) {
    return Boolean(this.sockets.get(userId)?.size);
  }

  /** E.g. on logout: close every open socket of that user. */
  disconnectUser(userId: string) {
    for (const ws of this.sockets.get(userId) ?? []) ws.close(4001, 'Logged out');
  }

  async close() {
    clearInterval(this.heartbeat);
    const now = new Date();
    const userIds = [...this.sockets.keys()];
    for (const set of this.sockets.values()) for (const ws of set) ws.close(1001, 'Server shutting down');
    this.sockets.clear();
    if (userIds.length) await UserModel.updateMany({ _id: { $in: userIds } }, { $set: { lastActiveAt: now } });
    this.wss.close();
  }
}
