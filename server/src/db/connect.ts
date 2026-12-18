import mongoose from 'mongoose';
import { env } from '../config/env';
import { logger } from '../lib/logger';

export async function connectDB(): Promise<typeof mongoose> {
  mongoose.set('strictQuery', true);

  mongoose.connection.on('disconnected', () => logger.warn('MongoDB disconnected'));
  mongoose.connection.on('reconnected', () => logger.info('MongoDB reconnected'));

  const conn = await mongoose.connect(env.MONGODB_URI, {
    dbName: env.MONGODB_DB,
    appName: 'ipl-live-server',
    serverSelectionTimeoutMS: 10_000,
  });

  logger.info({ db: env.MONGODB_DB, host: conn.connection.host }, 'MongoDB connected');
  return conn;
}

export async function disconnectDB(): Promise<void> {
  // Planned shutdown: drop the "unexpected disconnect" warning first.
  mongoose.connection.removeAllListeners('disconnected');
  await mongoose.disconnect();
}
