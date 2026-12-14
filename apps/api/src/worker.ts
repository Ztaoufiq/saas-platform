import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { assertAwsConfigSafeInStrictEnv } from './config/aws-guard';
import { assertEmailConfigSafeInStrictEnv } from './config/email-config.guard';
import { WorkerModule } from './infra/workers/worker.module';

async function bootstrap() {
  const logger = new Logger('WorkerBootstrap');
  const app = await NestFactory.createApplicationContext(WorkerModule, {
    logger: ['error', 'warn', 'log', 'debug', 'verbose'],
    bufferLogs: false,
  });
  const config = app.get(ConfigService);

  // Fail fast on unsafe AWS settings in production/staging before consuming.
  assertAwsConfigSafeInStrictEnv(config);

  // Fail fast on an unsafe email provider in production/staging.
  assertEmailConfigSafeInStrictEnv(config);

  await app.init();

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.log({ message: `Received ${signal}, shutting down worker` });
    void app
      .close()
      .then(() => {
        logger.log({ message: 'Worker closed gracefully' });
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
    'Worker bootstrap failed',
    err instanceof Error ? err : String(err),
  );
  process.exit(1);
});
