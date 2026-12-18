/**
 * Idempotent seed: safe to run any number of times.
 *
 *   npm run seed              -> insert missing teams + ensure the admin user exists
 *   npm run seed -- --reset   -> also restore every team to the baseline values
 *                                (subscribers get notified, since that's a real change)
 */
import bcrypt from 'bcryptjs';
import { usernameKey } from '@ipl/shared';
import { env } from '../src/config/env';
import { connectDB, disconnectDB } from '../src/db/connect';
import { logger } from '../src/lib/logger';
import { NotificationModel, StreamCheckpointModel, SubscriptionModel, TeamModel, UserModel } from '../src/models';
import { TEAMS } from '../src/data/teams';

const reset = process.argv.includes('--reset');

async function seedTeams() {
  const ops = TEAMS.map((team) => ({
    updateOne: {
      filter: { short: team.short },
      update: reset ? { $set: team } : { $setOnInsert: team },
      upsert: true,
      // Without this, Mongoose adds `$set: { updatedAt }` to every op, so a plain re-seed would
      // "modify" all teams and fire a change event for each. Only a real reset should touch them.
      timestamps: reset,
    },
  }));
  const res = await TeamModel.bulkWrite(ops);
  logger.info(
    { inserted: res.upsertedCount, updated: res.modifiedCount, total: await TeamModel.countDocuments() },
    reset ? 'Teams reset to baseline' : 'Teams seeded',
  );
}

async function seedAdmin() {
  const username = env.ADMIN_USERNAME;
  if (await UserModel.exists({ usernameKey: usernameKey(username) })) {
    logger.info({ username }, 'Admin user already exists');
    return;
  }
  if (!env.ADMIN_PASSWORD) {
    logger.warn('ADMIN_PASSWORD is not set (min 12 chars): skipping admin user creation');
    return;
  }
  const passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, 12);
  await UserModel.create({ username, passwordHash, role: 'admin' });
  logger.info({ username }, 'Admin user created');
}

async function main() {
  await connectDB();
  // Make sure every declared index (unique constraints included) exists before the app relies on it.
  await Promise.all(
    [UserModel, TeamModel, SubscriptionModel, NotificationModel, StreamCheckpointModel].map((m) => m.syncIndexes()),
  );
  await seedTeams();
  await seedAdmin();
}

main()
  .catch((err) => {
    logger.error(err, 'Seed failed');
    process.exitCode = 1;
  })
  .finally(disconnectDB);
