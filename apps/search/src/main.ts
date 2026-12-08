import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { setupSwagger } from './common/swagger';
import { assertAwsConfigSafeInStrictEnv } from './config/aws-guard';
import { assertJwtSecretConfiguredInStrictEnv } from './config/jwt-guard';
import { assertThrottleEnabledInStrictEnv } from './config/throttle-guard';
import { parseTrustProxy } from './config/trust-proxy';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log', 'debug', 'verbose'],
  });
  const logger = new Logger('SearchBootstrap');
  const config = app.get(ConfigService);

  const prefix = config.get<string>('API_PREFIX', 'api');
  const version = config.get<string>('API_VERSION', 'v1');
  const port = config.get<number>('PORT', 3003);

  const trustProxy = config.get<string | undefined>('TRUST_PROXY');
  if (trustProxy && trustProxy.trim().length > 0) {
    app.set('trust proxy', parseTrustProxy(trustProxy));
    logger.log({
      message: 'Trust proxy enabled',
      trustProxy,
    });
  }

  // Fail the bootstrap (unhandled throw) when the rate-limiting kill-switch
  // is used in production/staging; dev/test keep the tolerant behavior.
  assertThrottleEnabledInStrictEnv(config);

  // Fail the bootstrap in production/staging when JWT_SECRET is missing or too
  // short: serving 401s everywhere would mask the misconfiguration quietly.
  assertJwtSecretConfiguredInStrictEnv(config);

  // Fail the bootstrap when unsafe AWS settings (emulator/endpoint override)
  // are used in production/staging.
  assertAwsConfigSafeInStrictEnv(config);

  app.setGlobalPrefix(`${prefix}/${version}`);

  const corsOrigins = config.get<string | undefined>('CORS_ORIGINS');
  if (corsOrigins) {
    app.enableCors({
      origin: corsOrigins.split(',').map((origin) => origin.trim()),
      credentials: true,
    });
  } else {
    logger.warn({
      message: 'CORS_ORIGINS not set — all origins allowed (dev only)',
    });
    app.enableCors({ origin: true, credentials: true });
  }

  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());

  setupSwagger(app, version);

  await app.listen(port);
  logger.log({
    message: 'Search API started',
    port,
    prefix: `${prefix}/${version}`,
    swagger: `http://localhost:${port}/api/docs`,
  });
}

void bootstrap().catch((err: unknown) => {
  console.error(
    'Search API bootstrap failed',
    err instanceof Error ? err : String(err),
  );
  process.exit(1);
});