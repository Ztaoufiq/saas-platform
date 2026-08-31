import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import type { Queue } from 'bullmq';
import request from 'supertest';
import { QUEUES } from '@saas/shared';
import { DataSource } from 'typeorm';
import { AppModule } from '../src/app.module';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { OutboxStatus } from '../src/core/domain/outbox-entry.entity';
import { OutboxEntity } from '../src/infra/persistence/typeorm/outbox.entity';

async function waitFor<T>(
  fn: () => Promise<T>,
  predicate: (value: T) => boolean,
  timeoutMs = 15_000,
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let value = await fn();
  while (!predicate(value) && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    value = await fn();
  }
  if (!predicate(value)) {
    throw new Error(`Condition not met within ${timeoutMs}ms`);
  }
  return value;
}

describe('Transactional outbox e2e (outbox)', () => {
  let app: INestApplication;
  let dataSource: DataSource;
  let jwt: JwtService;
  let tenantId: string;
  let token: string;

  beforeAll(async () => {
    jest.setTimeout(60_000);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();

    dataSource = app.get(DataSource);

    await dataSource.query('TRUNCATE TABLE outbox CASCADE');
    await dataSource.query('TRUNCATE TABLE projects CASCADE');
    await dataSource.query('TRUNCATE TABLE users CASCADE');
    await dataSource.query('TRUNCATE TABLE tenants CASCADE');

    const config = app.get(ConfigService);
    const secret = config.get<string>('jwt.secret', '');
    jwt = new JwtService({ secret });

    const onboardingToken = jwt.sign({
      sub: 'onboarding',
      tenantId: 'tenant-a',
      email: 'onboarding@acme.test',
      role: 'member',
    });

    const create = await request(app.getHttpServer())
      .post('/api/v1/tenants')
      .set('Authorization', `Bearer ${onboardingToken}`)
      .send({ name: 'Outbox Tenant', slug: 'outbox-tenant' });

    if (create.status !== 201) {
      throw new Error(`Tenant creation failed: ${JSON.stringify(create.body)}`);
    }

    tenantId = create.body.id as string;
    token = jwt.sign({
      sub: 'owner-a',
      tenantId,
      email: 'owner-a@acme.test',
      role: 'owner',
    });
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('creates a project → OutboxEntry PENDING → relay → PROCESSED → event on events + n8n', async () => {
    const eventsQueue = app.get<Queue>(getQueueToken(QUEUES.EVENTS), {
      strict: false,
    });
    const n8nQueue = app.get<Queue>(getQueueToken(QUEUES.N8N), {
      strict: false,
    });
    const eventName = 'project.created';
    const eventsBefore = (await eventsQueue.getCompleted(0, 200)).filter(
      (job) => job.name === eventName,
    ).length;
    const n8nBefore = (await n8nQueue.getCompleted(0, 200)).filter(
      (job) => job.name === eventName,
    ).length;

    await request(app.getHttpServer())
      .post('/api/v1/projects')
      .set('Authorization', `Bearer ${token}`)
      .set('x-tenant-id', tenantId)
      .send({ name: 'Outbox Project', slug: 'outbox-project' })
      .expect(201);

    // 1. The event is durably persisted as a PENDING outbox entry first.
    const outboxRepo = dataSource.getRepository(OutboxEntity);
    await waitFor(
      () =>
        outboxRepo.find({
          where: { tenantId, type: eventName },
        }),
      (rows) =>
        rows.some((r) => r.status === OutboxStatus.Pending) &&
        rows[0]?.payload?.slug === 'outbox-project',
    );

    const pending = await outboxRepo.find({
      where: { tenantId, type: eventName },
    });
    expect(pending[0]).toMatchObject({
      tenantId,
      type: eventName,
      status: OutboxStatus.Pending,
    });

    // 2. Trigger the relay by enqueueing an immediate tick (no delay).
    const outboxQueue = app.get<Queue>(getQueueToken(QUEUES.OUTBOX), {
      strict: false,
    });
    await outboxQueue.add(
      'outbox-tick',
      { tick: Date.now() },
      { removeOnComplete: true, removeOnFail: true },
    );

    // 3. The entry is eventually marked PROCESSED (only after real fan-out success).
    await waitFor(
      async () => {
        const rows = await outboxRepo.find({ where: { tenantId, type: eventName } });
        return rows;
      },
      (rows) =>
        rows.length > 0 &&
        rows.every((r) => r.status === OutboxStatus.Processed),
    );

    // 4. The event has been published on the events queue (primary reference).
    await waitFor(
      async () =>
        (await eventsQueue.getCompleted(0, 200)).filter(
          (job) => job.name === eventName && job.data.tenantId === tenantId,
        ).length,
      (count) => count >= eventsBefore + 1,
    );

    // 5. The event has also been published on the n8n queue (secondary fan-out).
    await waitFor(
      async () =>
        (await n8nQueue.getCompleted(0, 200)).filter(
          (job) => job.name === eventName && job.data.tenantId === tenantId,
        ).length,
      (count) => count >= n8nBefore + 1,
    );
  });
});
