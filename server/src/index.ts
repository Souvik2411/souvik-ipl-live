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
import { createBblPoller } from './bbl/poller';
import { createSportmonksClient } from './bbl/sportmonks';

const hub = new Hub([env.CLIENT_ORIGIN]);
const scoreHub = new ScoreHub(() => currentScore(env.SCORE_SOURCE));
const server = http.createServer(createApp({ hub }));
let teamWatcher: TeamWatcher | undefined;
let scoreStream: WatcherHandle | undefined;
let relay: WatcherHandle | undefined;
let simulator: ReturnType<typeof startMatchSimulator> | undefined;
let bblPoller: ReturnType<typeof createBblPoller> | undefined;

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
  scoreStream = startScoreStream(scoreHub, env.SCORE_SOURCE);
  await Promise.all([relay.ready, teamWatcher.ready, scoreStream.ready]);
  if (env.SCORE_SOURCE === 'bbl') {
    bblPoller = createBblPoller({
      client: createSportmonksClient({ token: env.SPORTMONKS_API_TOKEN! }),
      leagueId: env.BBL_LEAGUE_ID,
      pollMs: env.BBL_POLL_SECONDS * 1000,
    });
    bblPoller.start();
  } else if (env.SIMULATOR === 'on') {
    simulator = startMatchSimulator();
  }
  logger.info({ scoreSource: env.SCORE_SOURCE }, 'Live score source');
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
  await bblPoller?.stop();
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
