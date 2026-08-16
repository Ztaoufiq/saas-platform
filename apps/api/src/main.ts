import { Logger, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { HttpExceptionFilter } from './common/filters/http-exception.filter';
import { setupSwagger } from './common/swagger';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  const logger = new Logger('Bootstrap');
  const config = app.get(ConfigService);

  const prefix = config.get<string>('API_PREFIX', 'api');
  const version = config.get<string>('API_VERSION', 'v1');
  const port = config.get<number>('PORT', 3001);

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
