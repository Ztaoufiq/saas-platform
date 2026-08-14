import { getQueueToken } from '@nestjs/bullmq';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import type { Job, Queue } from 'bullmq';
import { QUEUES } from '@saas/shared';
import { AppModule } from '../src/app.module';

async function waitForJobCompletion(job: Job, timeoutMs = 15_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  let state = await job.getState();
  while (state !== 'completed' && state !== 'failed' && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 250));
    state = await job.getState();
  }
  if (state === 'failed') {
    throw new Error(`Audit job failed: ${job.failedReason ?? 'unknown reason'}`);
  }
  if (state !== 'completed') {
    throw new Error(
      `Audit job did not complete within ${timeoutMs}ms (state=${state})`,
    );
  }
}

describe('Audit queue e2e (audit-queue)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    jest.setTimeout(60_000);

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    if (app) {
      await app.close();
    }
  });

  it('traite un job audit via BullMQ (completed)', async () => {
    const queue = app.get<Queue>(getQueueToken(QUEUES.AUDIT), { strict: false });

    const job = await queue.add(
      'audit-log',
      {
        tenantId: 'tenant-a',
        actorId: 'user-a',
        action: 'CREATE',
        resource: 'tenant',
      },
      { attempts: 3 },
    );

    await waitForJobCompletion(job);

    expect(await job.getState()).toBe('completed');
  });
});
