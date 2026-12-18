/**
 * Standalone score source: plays the live match ball by ball, writing to MongoDB.
 * Use with SIMULATOR=off on the server (otherwise both would bowl, doubling the speed).
 *
 *   npm run simulate
 */
import { connectDB, disconnectDB } from '../src/db/connect';
import { logger } from '../src/lib/logger';
import { startMatchSimulator } from '../src/simulator/runner';

await connectDB();
const sim = startMatchSimulator();

const stop = async () => {
  sim.stop();
  await disconnectDB();
  logger.info('Simulator stopped');
  process.exit(0);
};
process.on('SIGINT', () => void stop());
process.on('SIGTERM', () => void stop());
