import fs from 'node:fs';
import path from 'node:path';
import express from 'express';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import mongoose from 'mongoose';
import { pinoHttp } from 'pino-http';
import { env } from './config/env';
import { logger } from './lib/logger';
import { errorHandler, notFoundHandler } from './middleware/error';
import { adminRouter } from './routes/admin';
import { authRouter } from './routes/auth';
import { adminMatchRouter, matchRouter } from './routes/match';
import { notificationsRouter } from './routes/notifications';
import { subscriptionsRouter } from './routes/subscriptions';
import { teamsRouter } from './routes/teams';

export interface AppDeps {
  /** Lets logout close the user's open WebSockets. Optional so tests can omit it. */
  hub?: { disconnectUser(userId: string): void };
}

/** Builds the Express app without listening, so tests can drive it with supertest. */
export function createApp(deps: AppDeps = {}) {
  const app = express();

  app.disable('x-powered-by');
  // Behind Render's proxy: trust exactly one hop so req.ip (used by the rate limiter) is the real client.
  app.set('trust proxy', 1);

  app.use(
    helmet({
      contentSecurityPolicy: {
        directives: {
          defaultSrc: ["'self'"],
          connectSrc: ["'self'"], // API + same-origin WebSockets
          imgSrc: ["'self'", 'data:', 'https://cdn.sportmonks.com'], // BBL team logos
          styleSrc: ["'self'", "'unsafe-inline'"],
          scriptSrc: ["'self'"],
          objectSrc: ["'none'"],
          frameAncestors: ["'none'"],
        },
      },
    }),
  );
  if (env.NODE_ENV !== 'test') {
    app.use(pinoHttp({ logger, autoLogging: { ignore: (req) => req.url === '/api/health' } }));
  }
  app.use(express.json({ limit: '10kb' }));
  app.use(cookieParser());

  app.get('/api/health', (_req, res) => {
    const dbUp = mongoose.connection.readyState === 1;
    res.status(dbUp ? 200 : 503).json({ status: dbUp ? 'ok' : 'degraded', db: dbUp ? 'up' : 'down' });
  });

  app.use('/api/auth', authRouter(deps));
  app.use('/api/teams', teamsRouter);
  app.use('/api/subscriptions', subscriptionsRouter);
  app.use('/api/notifications', notificationsRouter);
  app.use('/api/match', matchRouter);
  app.use('/api/admin/match', adminMatchRouter);
  app.use('/api/admin', adminRouter);

  app.use('/api', notFoundHandler);

  // Production: this server also serves the built web app, so everything is one origin
  // (cookies stay first-party, WebSockets need no CORS). In dev, Vite serves the web app instead.
  const webDist = path.resolve(process.cwd(), '../web/dist');
  if (env.NODE_ENV === 'production' && fs.existsSync(webDist)) {
    app.use(express.static(webDist, { index: false, maxAge: '1y', immutable: true }));
    // SPA fallback: client-side routes (/admin, /register...) all get index.html, never cached.
    app.get(/^(?!\/api\/).*/, (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache');
      res.sendFile(path.join(webDist, 'index.html'));
    });
  }

  app.use(errorHandler);

  return app;
}
