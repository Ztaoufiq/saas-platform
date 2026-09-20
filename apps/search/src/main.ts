import { Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log', 'debug', 'verbose'],
  });
  const config = app.get(ConfigService);

  const prefix = config.get<string>('API_PREFIX', 'api');
  const version = config.get<string>('API_VERSION', 'v1');
  const port = config.get<number>('PORT', 3002);

  app.setGlobalPrefix(`${prefix}/${version}`);

  await app.listen(port);
  Logger.log({
    message: 'Search API started',
    port,
    prefix: `${prefix}/${version}`,
  });
}

void bootstrap().catch((err: unknown) => {
  console.error(
    'Search API bootstrap failed',
    err instanceof Error ? err : String(err),
  );
  process.exit(1);
});