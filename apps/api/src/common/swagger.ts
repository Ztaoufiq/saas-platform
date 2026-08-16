import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/**
 * Configure la documentation Swagger de l'application.
 * Partagée entre le bootstrap (main.ts) et les tests e2e.
 */
export function setupSwagger(app: INestApplication, version: string): void {
  const swaggerConfig = new DocumentBuilder()
    .setTitle('SaaS Plateforme API')
    .setDescription('API NestJS - Clean Architecture - Multi-tenant')
    .setVersion(version)
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);
}
