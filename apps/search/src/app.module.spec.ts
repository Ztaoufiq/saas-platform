import { getQueueToken } from '@nestjs/bullmq';
import { ConfigService } from '@nestjs/config';
import { getDataSourceToken } from '@nestjs/typeorm';
import { Test } from '@nestjs/testing';
import { QUEUES } from '@saas/shared';
import { CORRELATION_CONTEXT } from './core/application/ports/correlation-context';
import { METRICS_COLLECTOR } from './core/application/ports/metrics-collector.port';
import { SEARCH_SOURCE_REPOSITORY } from './core/application/ports/search-source.repository';
import { ReconcileIndexUseCase } from './core/application/use-cases/reconcile-index.use-case';
import { AppModule } from './app.module';
import { SearchReconcileProcessor } from './infra/reconcile/search-reconcile.processor';

describe('AppModule', () => {
  it('compiles the Search API composition root', async () => {
    // The HTTP API bootstraps its own read-only Postgres DataSource; unit tests
    // replace it with a stub so no real connection is attempted offline.
    // The reconciliation scheduler is stubbed too: BullMQ would otherwise open
    // a Redis connection during bootstrap and keep the Jest worker alive.
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(getDataSourceToken())
      .useValue({ manager: {} })
      .overrideProvider(SearchReconcileProcessor)
      .useValue({})
      .overrideProvider(getQueueToken(QUEUES.SEARCH_RECONCILE))
      .useValue({ add: jest.fn() })
      .compile();

    expect(moduleRef).toBeDefined();
  });

  it('declares the four dependencies of the reconcile processor', () => {
    // The provider is stubbed above (it would open a Redis connection), so the
    // injection metadata is asserted instead: a mistyped token would otherwise
    // only surface at the first production boot.
    const injections = Reflect.getMetadata(
      'self:paramtypes',
      SearchReconcileProcessor,
    ) as { index: number; param: unknown }[];

    expect(
      Object.fromEntries(
        injections.map(({ index, param }) => [index, param]),
      ),
    ).toEqual({
      0: getQueueToken(QUEUES.SEARCH_RECONCILE),
      1: SEARCH_SOURCE_REPOSITORY,
      3: METRICS_COLLECTOR,
      4: CORRELATION_CONTEXT,
    });
  });

  it('keeps the use case and ConfigService resolvable by their class type', () => {
    // These two parameters carry no @Inject: they rely on design:paramtypes, so
    // the processor must import ReconcileIndexUseCase as a value (a type-only
    // import erases the metadata and Nest constructs the processor without it).
    const designTypes = Reflect.getMetadata(
      'design:paramtypes',
      SearchReconcileProcessor,
    ) as unknown[];

    expect(designTypes[2]).toBe(ReconcileIndexUseCase);
    expect(designTypes[5]).toBe(ConfigService);
  });
});