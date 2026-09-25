import { INestApplication, ValidationPipe } from '@nestjs/common';
import { getQueueToken } from '@nestjs/bullmq';
import { getDataSourceToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { sign } from 'jsonwebtoken';
import request from 'supertest';
import { QUEUES } from '@saas/shared';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import {
  SEARCH_INDEX_REPOSITORY,
} from '../src/core/application/ports/search-index.repository';
import {
  SEARCH_QUERY_REPOSITORY,
} from '../src/core/application/ports/search-query.repository';
import {
  SEARCH_SOURCE_REPOSITORY,
} from '../src/core/application/ports/search-source.repository';
import { SearchDocument } from '../src/core/domain/search-document.entity';
import { SEARCH_RESOURCE_TYPES } from '../src/core/domain/search-document.entity';
import { ELASTICSEARCH_CLIENT } from '../src/infra/search/elasticsearch.constants';
import { SearchReconcileProcessor } from '../src/infra/reconcile/search-reconcile.processor';

const JWT_SECRET = 'e2e-jwt-secret-that-is-long-enough-123456';

const TENANT_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_TENANT_ID = '22222222-2222-4222-8222-222222222222';

function buildToken(tenantId: string, role: 'owner' | 'admin' | 'member'): string {
  return sign(
    { sub: 'user-1', tenantId, email: 'u@b.test', role },
    JWT_SECRET,
    { algorithm: 'HS256' },
  );
}

function hit(doc: SearchDocument) {
  return {
    tenantId: doc.tenantId,
    resourceType: doc.resourceType,
    resourceId: doc.resourceId,
    fields: doc.fields,
    updatedAt: doc.updatedAt,
  };
}

describe('Search API (e2e', () => {
  let app: INestApplication;

  const queryRepository = { search: jest.fn() };
  const indexRepository = {
    upsert: jest.fn(),
    byResource: jest.fn(),
    delete: jest.fn(),
    bulkUpsert: jest.fn(),
    countByTenant: jest.fn(),
  };
  const sourceRepository = {
    listForTenant: jest.fn(),
    listTenantIds: jest.fn().mockResolvedValue([]),
  };

  beforeAll(async () => {
    process.env.JWT_SECRET = JWT_SECRET;
    process.env.NODE_ENV = 'test';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      // No real Elasticsearch/Postgres connections offline: swap the ES client
      // (so the `ensureSearchIndex` lifecycle is inert), the read-only source
      // repository and both query/index adapters for in-memory fakes.
      .overrideProvider(getDataSourceToken())
      .useValue({ manager: {} })
      .overrideProvider(ELASTICSEARCH_CLIENT)
      .useValue({ indices: { exists: jest.fn().mockResolvedValue(true) } })
      .overrideProvider(SEARCH_QUERY_REPOSITORY)
      .useValue(queryRepository)
      .overrideProvider(SEARCH_INDEX_REPOSITORY)
      .useValue(indexRepository)
      .overrideProvider(SEARCH_SOURCE_REPOSITORY)
      .useValue(sourceRepository)
      // The reconciliation scheduler is stubbed: BullMQ would otherwise open a
      // Redis connection during bootstrap and keep the Jest worker alive.
      .overrideProvider(SearchReconcileProcessor)
      .useValue({})
      .overrideProvider(getQueueToken(QUEUES.SEARCH_RECONCILE))
      .useValue({ add: jest.fn() })
      .compile();

    app = moduleRef.createNestApplication();
    // Mirror main.ts bootstrap (prefix, ValidationPipe, error mapping).
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('GET /search?q=acme returns the tenant-scoped hits', async () => {
    const project = SearchDocument.create({
      tenantId: TENANT_ID,
      resourceType: SEARCH_RESOURCE_TYPES.PROJECT,
      resourceId: 'project-1',
      fields: { name: 'Acme rocketry' },
      updatedAt: new Date('2026-09-20T10:00:00.000Z'),
    });
    queryRepository.search.mockResolvedValue({ hits: [hit(project)], total: 1 });

    const res = await request(app.getHttpServer())
      .get('/api/v1/search')
      .set('Authorization', `Bearer ${buildToken(TENANT_ID, 'member')}`)
      .set('x-tenant-id', TENANT_ID)
      .query({ q: 'acme', limit: 10 })
      .expect(200);

    expect(res.body).toEqual({
      items: [
        {
          resourceType: 'project',
          resourceId: 'project-1',
          fields: { name: 'Acme rocketry' },
        },
      ],
      total: 1,
      nextFrom: null,
    });
    expect(queryRepository.search).toHaveBeenCalledWith({
      tenantId: TENANT_ID,
      query: 'acme',
      limit: 10,
      from: 0,
    });
  });

  it('GET /search rejects a x-tenant-id that does not match the JWT tenant', async () => {
    const res = await request(app.getHttpServer())
      .get('/api/v1/search')
      .set('Authorization', `Bearer ${buildToken(TENANT_ID, 'member')}`)
      .set('x-tenant-id', OTHER_TENANT_ID)
      .query({ q: 'acme' })
      .expect(401);

    expect(queryRepository.search).not.toHaveBeenCalled();
    expect(res.body.message).toBe(
      "L'utilisateur n'appartient pas au tenant de la requête",
    );
  });

  it('GET /search rejects a missing bearer token', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/search')
      .set('x-tenant-id', TENANT_ID)
      .query({ q: 'acme' })
      .expect(401);
  });

  it('GET /search rejects an invalid query (too short)', async () => {
    await request(app.getHttpServer())
      .get('/api/v1/search')
      .set('Authorization', `Bearer ${buildToken(TENANT_ID, 'member')}`)
      .set('x-tenant-id', TENANT_ID)
      .query({ q: 'a' })
      .expect(400);
  });

  it('POST /search/reindex is reserved to owner/admin', async () => {
    sourceRepository.listForTenant.mockResolvedValue({
      documents: [],
      hasMore: false,
    });

    await request(app.getHttpServer())
      .post('/api/v1/search/reindex')
      .set('Authorization', `Bearer ${buildToken(TENANT_ID, 'member')}`)
      .set('x-tenant-id', TENANT_ID)
      .send({ limit: 50 })
      .expect(403);

    expect(sourceRepository.listForTenant).not.toHaveBeenCalled();
  });

  it('POST /search/reindex reconciles for an owner', async () => {
    sourceRepository.listForTenant.mockResolvedValue({
      documents: [
        SearchDocument.create({
          tenantId: TENANT_ID,
          resourceType: SEARCH_RESOURCE_TYPES.USER,
          resourceId: 'user-1',
          fields: { name: 'user-1' },
          updatedAt: new Date('2026-09-20T10:00:00.000Z'),
        }),
      ],
      hasMore: false,
    });
    indexRepository.byResource.mockResolvedValue(null);

    const res = await request(app.getHttpServer())
      .post('/api/v1/search/reindex')
      .set('Authorization', `Bearer ${buildToken(TENANT_ID, 'owner')}`)
      .set('x-tenant-id', TENANT_ID)
      .send({ limit: 50 })
      .expect(200);

    expect(res.body).toEqual({ scanned: 1, repaired: 1 });
    expect(indexRepository.upsert).toHaveBeenCalledTimes(1);
  });

  it('DELETE /search/resources is idempotent and returns 204 for an admin', async () => {
    indexRepository.delete.mockResolvedValue(undefined);

    await request(app.getHttpServer())
      .delete('/api/v1/search/resources')
      .set('Authorization', `Bearer ${buildToken(TENANT_ID, 'admin')}`)
      .set('x-tenant-id', TENANT_ID)
      .send({ resourceType: 'project', resourceId: 'project-1' })
      .expect(204);

    expect(indexRepository.delete).toHaveBeenCalledWith(
      TENANT_ID,
      'project',
      'project-1',
    );
  });

  it('DELETE /search/resources rejects an unsupported resource type', async () => {
    await request(app.getHttpServer())
      .delete('/api/v1/search/resources')
      .set('Authorization', `Bearer ${buildToken(TENANT_ID, 'admin')}`)
      .set('x-tenant-id', TENANT_ID)
      .send({ resourceType: 'billing', resourceId: 'x' })
      .expect(400);
  });
});