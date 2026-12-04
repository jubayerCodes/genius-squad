import app from './app.js';
import { getJwtSecret } from './lib/auth.js';
import { prisma } from './lib/prisma.js';

if (process.env.NODE_ENV === 'production') {
  getJwtSecret();
}

const PORT = process.env.PORT || 5000;

const server = app.listen(PORT);

const shutdown = (signal: string) => {
  server.close(() => {
    prisma.$disconnect().finally(() => {
      if (signal === 'unhandledRejection') {
        process.exit(1);
      }
      process.exit(0);
    });
  });
};

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));

process.on('unhandledRejection', (err: any) => {
  console.error('Unhandled Rejection detected! Shutting down gracefully...', err?.message || err);
  shutdown('unhandledRejection');
});

process.on('uncaughtException', (err: any) => {
  console.error('Uncaught Exception detected! Exiting...', err?.message || err);
  process.exit(1);
});
