import { searchEventId } from '../../domain/search-event-id';
import type { SearchIndexedEvent } from '../../domain/search-indexed-event';
import {
  SEARCH_RESOURCE_TYPES,
  SearchDocument,
} from '../../domain/search-document.entity';
import type { MetricsCollector } from '../ports/metrics-collector.port';
import type { SearchDedupStore } from '../ports/search-dedup.store';
import type { SearchEnricher } from '../ports/search-enricher';
import type { SearchIndexRepository } from '../ports/search-index.repository';
import { IndexEventUseCase } from './index-event.use-case';

const baseEvent: SearchIndexedEvent = {
  type: 'project.created',
  tenantId: 'tenant-1',
  occurredAt: '2026-09-20T10:00:00.000Z',
  payload: { projectId: 'project-42', name: 'Acme' },
  correlationId: 'corr-1',
};

function buildHarness() {
  const dedupStore: SearchDedupStore = {
    checkAndMark: jest.fn(),
    unmark: jest.fn(),
  };
  const enricher: SearchEnricher = { enrich: jest.fn() };
  const indexRepository: SearchIndexRepository = {
    upsert: jest.fn(),
    byResource: jest.fn(),
    delete: jest.fn(),
    bulkUpsert: jest.fn(),
    countByTenant: jest.fn(),
  };
  const metrics: MetricsCollector = {
    recordJobProcessed: jest.fn(),
    recordJobFailed: jest.fn(),
    updateQueueDepth: jest.fn(),
    incSearchIndexed: jest.fn(),
    recordSearchReconcileLag: jest.fn(),
    categorizeError: jest.fn().mockReturnValue('infrastructure'),
    getMetricsText: jest.fn(),
  };

  const useCase = new IndexEventUseCase(
    dedupStore,
    enricher,
    indexRepository,
    metrics,
  );

  return { useCase, dedupStore, enricher, indexRepository, metrics };
}

describe('IndexEventUseCase', () => {
  it('indexes a first-delivery event and records metrics', async () => {
    const h = buildHarness();
    (h.dedupStore.checkAndMark as jest.Mock).mockResolvedValue(true);
    const document = SearchDocument.create({
      tenantId: 'tenant-1',
      resourceType: SEARCH_RESOURCE_TYPES.PROJECT,
      resourceId: 'project-42',
      fields: { name: 'Acme' },
      updatedAt: new Date('2026-09-20T10:00:00.000Z'),
    });
    (h.enricher.enrich as jest.Mock).mockResolvedValue(document);

    const result = await h.useCase.execute(baseEvent);

    expect(result).toBe('indexed');
    expect(h.dedupStore.checkAndMark).toHaveBeenCalledWith(searchEventId(baseEvent));
    expect(h.enricher.enrich).toHaveBeenCalledWith(baseEvent);
    expect(h.indexRepository.upsert).toHaveBeenCalledWith(document);
    expect(h.metrics.incSearchIndexed).toHaveBeenCalledWith('project');
    expect(h.metrics.recordJobProcessed).toHaveBeenCalledWith('search', 'indexed');
    expect(h.dedupStore.unmark).not.toHaveBeenCalled();
  });

  it('skips a replayed event without enriching or indexing', async () => {
    const h = buildHarness();
    (h.dedupStore.checkAndMark as jest.Mock).mockResolvedValue(false);

    const result = await h.useCase.execute(baseEvent);

    expect(result).toBe('duplicate');
    expect(h.enricher.enrich).not.toHaveBeenCalled();
    expect(h.indexRepository.upsert).not.toHaveBeenCalled();
  });

  it('rolls back the dedup mark and records a failure when enrichment fails', async () => {
    const h = buildHarness();
    (h.dedupStore.checkAndMark as jest.Mock).mockResolvedValue(true);
    (h.enricher.enrich as jest.Mock).mockRejectedValue(
      new Error('source unavailable'),
    );

    await expect(h.useCase.execute(baseEvent)).rejects.toThrow(
      'source unavailable',
    );

    expect(h.dedupStore.unmark).toHaveBeenCalledWith(searchEventId(baseEvent));
    expect(h.metrics.recordJobFailed).toHaveBeenCalledWith('search', 'infrastructure');
    expect(h.indexRepository.upsert).not.toHaveBeenCalled();
  });

  it('rolls back the dedup mark and records a failure when the upsert fails', async () => {
    const h = buildHarness();
    (h.dedupStore.checkAndMark as jest.Mock).mockResolvedValue(true);
    (h.enricher.enrich as jest.Mock).mockResolvedValue(
      SearchDocument.create({
        tenantId: 'tenant-1',
        resourceType: SEARCH_RESOURCE_TYPES.PROJECT,
        resourceId: 'project-42',
        fields: { name: 'Acme' },
        updatedAt: new Date('2026-09-20T10:00:00.000Z'),
      }),
    );
    (h.indexRepository.upsert as jest.Mock).mockRejectedValue(
      new Error('es unavailable'),
    );

    await expect(h.useCase.execute(baseEvent)).rejects.toThrow('es unavailable');

    expect(h.dedupStore.unmark).toHaveBeenCalledWith(searchEventId(baseEvent));
    expect(h.metrics.recordJobFailed).toHaveBeenCalledWith('search', 'infrastructure');
  });
});