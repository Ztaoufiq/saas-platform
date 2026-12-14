import { ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { json } from 'express';
import type { IncomingMessage } from 'http';
import { Logger } from 'nestjs-pino';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { setupSwagger } from './common/swagger';
import { assertAwsConfigSafeInStrictEnv } from './config/aws-guard';
import { assertEmailConfigSafeInStrictEnv } from './config/email-config.guard';
import { assertThrottleEnabledInStrictEnv } from './config/throttle-guard';
import { parseTrustProxy } from './config/trust-proxy';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, {
    logger: ['error', 'warn', 'log', 'debug', 'verbose'],
  });
  const logger = app.get(Logger);
  const config = app.get(ConfigService);

  const prefix = config.get<string>('API_PREFIX', 'api');
  const version = config.get<string>('API_VERSION', 'v1');
  const port = config.get<number>('PORT', 3001);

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

  // Fail the bootstrap when unsafe AWS settings (emulator/endpoint override)
  // are used in production/staging.
  assertAwsConfigSafeInStrictEnv(config);

  // Fail the bootstrap when the email provider is unsafe for the environment
  // (production/staging require EMAIL_PROVIDER=ses with a configured SES_FROM).
  assertEmailConfigSafeInStrictEnv(config);

  // Stripe webhooks require the raw body for HMAC signature verification.
  // We capture rawBody on requests to /webhooks/stripe before JSON parsing.
  app.use(
    json({
      verify: (req: IncomingMessage, _res, buf: Buffer) => {
        const url = (req as unknown as Record<string, unknown>).url;
        if (typeof url === 'string' && url.includes('/webhooks/stripe')) {
          (req as unknown as Record<string, unknown>).rawBody = buf;
        }
      },
    }),
  );

  app.setGlobalPrefix(`${prefix}/${version}`);

  const corsOrigins = config.get<string>('cors.origins');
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

  const swaggerVersion = config.get<string>('API_VERSION', 'v1');
  setupSwagger(app, swaggerVersion);

  await app.listen(port);
  logger.log({
    message: 'API started',
    port,
    prefix: `${prefix}/${version}`,
    swagger: `http://localhost:${port}/api/docs`,
  });
}

void bootstrap().catch((err: unknown) => {
  console.error(
    'API bootstrap failed',
    err instanceof Error ? err : String(err),
  );
  process.exit(1);
});
