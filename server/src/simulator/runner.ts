import { MATCH_SPEEDS } from '@ipl/shared';
import { logger } from '../lib/logger';
import { advance, newMatch, randomFixture, type Rng } from './match-sim';
import { LIVE_MATCH_ID, getLiveMatch, matchCollection } from './match-store';

/**
 * Score source: plays one ball per tick and writes the new state to MongoDB.
 * It never talks to clients: the `matches` change stream does that, so the score feed works the
 * same whether the data comes from this simulator, a script, or a manual edit in mongosh.
 */
export function startMatchSimulator(rng: Rng = Math.random) {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;

  const tick = async () => {
    let delay: number = MATCH_SPEEDS.normal;
    try {
      const current = await getLiveMatch();
      if (!current) {
        const [home, away] = randomFixture(rng);
        await matchCollection().insertOne(newMatch(home, away, rng));
        logger.info({ home, away }, 'Simulator started a new match');
      } else {
        delay = MATCH_SPEEDS[current.speed] ?? MATCH_SPEEDS.normal;
        const next = advance(current, rng);
        // Optimistic concurrency: if an admin action changed the match since we read it (seq moved),
        // this write matches nothing and is simply dropped. No lost updates, no locks.
        if (next) await matchCollection().replaceOne({ _id: LIVE_MATCH_ID, seq: current.seq }, next);
      }
    } catch (err) {
      logger.error({ err }, 'Simulator tick failed');
    }
    if (!stopped) timer = setTimeout(() => void tick(), delay);
  };

  timer = setTimeout(() => void tick(), 0);
  logger.info('Match simulator running');

  return {
    stop() {
      stopped = true;
      clearTimeout(timer);
    },
  };
}
