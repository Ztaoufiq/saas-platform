import { getQueueToken } from '@nestjs/bullmq';
import { Global, Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import { QUEUES } from '@saas/shared';
import { AUDIT_LOG_REPOSITORY } from '../../core/application/ports/audit-log.repository';
import { CORRELATION_CONTEXT } from '../../core/application/ports/correlation-context';
import type { DomainEvent } from '../../core/application/ports/domain-event-publisher';
import { METRICS_COLLECTOR } from '../../core/application/ports/metrics-collector.port';
import { OUTBOX_REPOSITORY } from '../../core/application/ports/outbox.repository';
import { AsyncLocalStorageCorrelationContext } from '../correlation/async-local-storage-correlation-context';
import { BullMqQueueDepthMonitor } from './bullmq-queue-depth.monitor';
import { DOMAIN_EVENT_FANOUT } from './domain-event.fanout';
import { QueueModule } from './queue.module';

// Global providers normally brought by @Global() app modules (metrics,
// correlation, persistence mocks). Without mocks, compiling QueueModule alone
// would fail DI resolution.
@Global()
@Module({
  providers: [
    { provide: OUTBOX_REPOSITORY, useValue: {} },
    { provide: AUDIT_LOG_REPOSITORY, useValue: {} },
    { provide: METRICS_COLLECTOR, useValue: {} },
    {
      provide: CORRELATION_CONTEXT,
      useValue: new AsyncLocalStorageCorrelationContext(),
    },
  ],
  exports: [
    OUTBOX_REPOSITORY,
    AUDIT_LOG_REPOSITORY,
    METRICS_COLLECTOR,
    CORRELATION_CONTEXT,
  ],
})
class QueueModuleTestGlobals {}

function queueMock(): { add: jest.Mock; getJobCounts: jest.Mock } {
  return {
    add: jest.fn().mockResolvedValue(undefined),
    getJobCounts: jest
      .fn()
      .mockResolvedValue({ waiting: 0, active: 0, delayed: 0 }),
  };
}

describe('QueueModule', () => {
  it('registers the search fan-out queue and wires it into the fanout adapter', async () => {
    const auditQueue = queueMock();
    const emailQueue = queueMock();
    const eventsQueue = queueMock();
    const n8nQueue = queueMock();
    const searchQueue = queueMock();
    const outboxQueue = queueMock();

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          cache: false,
          ignoreEnvFile: true,
        }),
        QueueModuleTestGlobals,
        QueueModule,
      ],
    })
      .overrideProvider(getQueueToken(QUEUES.AUDIT)).useValue(auditQueue)
      .overrideProvider(getQueueToken(QUEUES.EMAIL)).useValue(emailQueue)
      .overrideProvider(getQueueToken(QUEUES.EVENTS)).useValue(eventsQueue)
      .overrideProvider(getQueueToken(QUEUES.N8N)).useValue(n8nQueue)
      .overrideProvider(getQueueToken(QUEUES.SEARCH)).useValue(searchQueue)
      .overrideProvider(getQueueToken(QUEUES.OUTBOX)).useValue(outboxQueue)
      .compile();

    expect(moduleRef.get(getQueueToken(QUEUES.SEARCH))).toBe(searchQueue);
    expect(moduleRef.get(BullMqQueueDepthMonitor)).toBeInstanceOf(
      BullMqQueueDepthMonitor,
    );

    const fanout = moduleRef.get<{
      publish: (event: DomainEvent) => Promise<{ deliveredQueues: string[] }>;
    }>(DOMAIN_EVENT_FANOUT);

    const event: DomainEvent = {
      type: 'user.registered',
      tenantId: 'tenant-1',
      occurredAt: '2026-08-26T10:00:00.000Z',
      payload: { userId: 'user-1' },
    };
    await fanout.publish(event);

    expect(searchQueue.add).toHaveBeenCalledWith(
      'user.registered',
      event,
      expect.objectContaining({ attempts: 3, removeOnComplete: 100 }),
    );
    expect(eventsQueue.add).toHaveBeenCalledTimes(1);
    expect(n8nQueue.add).toHaveBeenCalledTimes(1);
  });
});