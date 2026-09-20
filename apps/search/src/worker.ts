import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { SearchWorkerModule } from './infra/workers/search-worker.module';

async function bootstrap() {
  const logger = new Logger('SearchWorkerBootstrap');
  const app = await NestFactory.createApplicationContext(SearchWorkerModule, {
    logger: ['error', 'warn', 'log', 'debug', 'verbose'],
    bufferLogs: false,
  });

  await app.init();

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.log({ message: `Received ${signal}, shutting down search worker` });
    void app
      .close()
      .then(() => {
        logger.log({ message: 'Search worker closed gracefully' });
        process.exit(0);
      })
      .catch((err: unknown) => {
        logger.error({
          message: 'Error during graceful shutdown',
          reason: err instanceof Error ? err.message : String(err),
        });
        process.exit(1);
      });
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

void bootstrap().catch((err: unknown) => {
  console.error(
    'Search worker bootstrap failed',
    err instanceof Error ? err : String(err),
  );
  process.exit(1);
});