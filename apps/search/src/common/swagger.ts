import type { INestApplication } from '@nestjs/common';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';

/**
 * Swagger documentation of the search API (mirrors the API conventions:
 * bearer auth + x-tenant-id global header).
 */
export function setupSwagger(app: INestApplication, version: string): void {
  const swaggerConfig = new DocumentBuilder()
    .setTitle('SaaS Search API')
    .setDescription('Service de recherche Elasticsearch - Clean Architecture - Multi-tenant')
    .setVersion(version)
    .addBearerAuth()
    .addGlobalParameters({
      name: 'x-tenant-id',
      in: 'header',
      required: false,
      description:
        'Identifiant du tenant (uuid) — requis sur les routes protégées',
      schema: { type: 'string', format: 'uuid' },
    })
    .build();
  const document = SwaggerModule.createDocument(app, swaggerConfig);
  SwaggerModule.setup('api/docs', app, document);
}