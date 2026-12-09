import { createApp } from './app.js';
import { env } from './config/env.js';
import { disconnectDatabase } from './lib/prisma.js';

const app = createApp();

const server = app.listen(env.apiPort, () => {
  console.log(`[@kottravai/api] listening on http://localhost:${String(env.apiPort)}`);
});

function shutdown(signal: string): void {
  console.log(`[@kottravai/api] received ${signal}, shutting down...`);
  server.close(() => {
    void disconnectDatabase()
      .catch((err: unknown) => {
        console.error(
          'Error disconnecting Prisma client:',
          err instanceof Error ? err.message : err,
        );
      })
      .finally(() => {
        process.exit(0);
      });
  });
}

process.on('SIGINT', () => {
  shutdown('SIGINT');
});

process.on('SIGTERM', () => {
  shutdown('SIGTERM');
});
