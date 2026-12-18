import http from 'node:http';
import { createApp } from './app';
import { env } from './config/env';
import { connectDB, disconnectDB } from './db/connect';
import { logger } from './lib/logger';
import { Hub } from './realtime/hub';
import { ScoreHub } from './realtime/score-hub';
import { currentScore, startScoreStream } from './realtime/score-stream';
import { startNotificationRelay } from './realtime/notification-relay';
import { startTeamWatcher, type TeamWatcher } from './realtime/team-change-engine';
import type { WatcherHandle } from './realtime/change-stream';
import { startMatchSimulator } from './simulator/runner';

const hub = new Hub([env.CLIENT_ORIGIN]);
const scoreHub = new ScoreHub(currentScore);
const server = http.createServer(createApp({ hub }));
let teamWatcher: TeamWatcher | undefined;
let scoreStream: WatcherHandle | undefined;
let relay: WatcherHandle | undefined;
let simulator: ReturnType<typeof startMatchSimulator> | undefined;

// WebSocket routing: one upgrade handler per path; anything else is refused.
server.on('upgrade', (req, socket, head) => {
  const { pathname } = new URL(req.url ?? '/', 'http://localhost');
  if (pathname === '/ws') {
    hub.handleUpgrade(req, socket, head).catch((err) => {
      logger.error({ err }, 'WebSocket upgrade failed');
      socket.destroy();
    });
    return;
  }
  if (pathname === '/ws/score') {
    scoreHub.handleUpgrade(req, socket, head);
    return;
  }
  socket.destroy();
});

async function main() {
  await connectDB();
  relay = startNotificationRelay(hub);
  teamWatcher = startTeamWatcher(hub);
  scoreStream = startScoreStream(scoreHub);
  await Promise.all([relay.ready, teamWatcher.ready, scoreStream.ready]);
  if (env.SIMULATOR === 'on') simulator = startMatchSimulator();
  server.listen(env.PORT, () => logger.info({ port: env.PORT }, 'HTTP server listening'));
}

let shuttingDown = false;
async function shutdown(signal: string) {
  if (shuttingDown) return;
  shuttingDown = true;
  logger.info({ signal }, 'Shutting down');
  // Stop accepting connections, close sockets (recording "last active"), stop the stream, then the DB.
  server.close();
  server.closeIdleConnections();
  simulator?.stop();
  scoreHub.close();
  await hub.close();
  await Promise.all([teamWatcher?.stop(), scoreStream?.stop(), relay?.stop()]);
  await disconnectDB();
  process.exit(0);
}

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

main().catch((err) => {
  logger.fatal(err, 'Failed to start');
  process.exit(1);
});
