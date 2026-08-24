import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { setupSwagger } from './common/swagger';
import { Environment } from './config/env.validation';
import { parseTrustProxy } from './config/trust-proxy';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule);
  const logger = new Logger('Bootstrap');
  const config = app.get(ConfigService);

  const prefix = config.get<string>('API_PREFIX', 'api');
  const version = config.get<string>('API_VERSION', 'v1');
  const port = config.get<number>('PORT', 3001);

  // Behind ALB/nginx, req.ip defaults to the proxy address: without trusting
  // the proxy every client would share a single rate-limit bucket (outage
  // under load). TRUST_PROXY is normalized by parseTrustProxy() into what
  // Express accepts (hop count, boolean, preset or IP/CIDR list); passing raw
  // strings such as "true" would crash at bootstrap. Leave it unset for local
  // development (clients connect directly).
  const trustProxy = config.get<string | undefined>('TRUST_PROXY');
  if (trustProxy && trustProxy.trim().length > 0) {
    app.set('trust proxy', parseTrustProxy(trustProxy));
    logger.log(`Trust proxy activé : ${trustProxy}`);
  }

  // Strong warning only: the kill-switch must stay usable during incidents,
  // but a production deployment without rate limiting deserves a loud trace.
  if (
    !config.get<boolean>('throttle.enabled', true) &&
    config.get<Environment>('NODE_ENV', Environment.Development) ===
      Environment.Production
  ) {
    logger.error(
      'Rate limiting désactivé (THROTTLE_ENABLED=false) en production : exposition accrue aux abus',
    );
  }

  app.setGlobalPrefix(`${prefix}/${version}`);

  const corsOrigins = config.get<string>('cors.origins');
  if (corsOrigins) {
    app.enableCors({
      origin: corsOrigins.split(',').map((origin) => origin.trim()),
      credentials: true,
    });
  } else {
    logger.warn(
      'CORS_ORIGINS non défini — toutes les origines autorisées (dev uniquement)',
    );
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
  logger.log(`API démarrée sur http://localhost:${port}/${prefix}/${version}`);
  logger.log(`Swagger : http://localhost:${port}/api/docs`);
}

void bootstrap();
