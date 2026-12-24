import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    setupFiles: ['./test/setup.ts'],
    // Tests never read server/.env: they run against an in-memory MongoDB replica set.
    env: {
      NODE_ENV: 'test',
      MONGODB_URI: 'mongodb://in-memory-placeholder',
      JWT_SECRET: 'test-secret-that-is-definitely-at-least-32-chars',
      SCORE_SOURCE: 'simulator',
      SPORTMONKS_API_TOKEN: '',
    },
    testTimeout: 30_000,
    hookTimeout: 120_000, // first run downloads the MongoDB binary
  },
});
