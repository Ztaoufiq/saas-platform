import { searchEventId } from '../../domain/search-event-id';
import type { SearchIndexedEvent } from '../../domain/search-indexed-event';
import type { MetricsCollector } from '../ports/metrics-collector.port';
import type { SearchDedupStore } from '../ports/search-dedup.store';
import type { SearchEnricher } from '../ports/search-enricher';
import type { SearchIndexRepository } from '../ports/search-index.repository';

export type IndexEventResult = 'indexed' | 'duplicate';

/**
 * Search worker use case: dedups the event (first-wins atomic), enriches it
 * from the source of truth, upserts the search document and records metrics.
 * The dedup marker is rolled back on error so a worker retry can re-process
 * the event (at-least-once). If the rollback is lost (Redis down), the
 * redelivery is skipped as duplicate: the event is then only recovered by the
 * periodic reconciliation (ReconcileIndexUseCase, best-effort backstop).
 * The marker TTL bounds the crash-window between checkAndMark and upsert. The
 * correlation context is seeded by the caller (worker host) before execute().
 */
export class IndexEventUseCase {
  constructor(
    private readonly dedupStore: SearchDedupStore,
    private readonly enricher: SearchEnricher,
    private readonly indexRepository: SearchIndexRepository,
    private readonly metrics: MetricsCollector,
  ) {}

  async execute(event: SearchIndexedEvent): Promise<IndexEventResult> {
    const eventId = searchEventId(event);
    const firstDelivery = await this.dedupStore.checkAndMark(eventId);
    if (!firstDelivery) {
      return 'duplicate';
    }

    try {
      const document = await this.enricher.enrich(event);
      await this.indexRepository.upsert(document);

      this.metrics.incSearchIndexed(document.resourceType);
      this.metrics.recordJobProcessed('search', 'indexed');

      return 'indexed';
    } catch (error) {
      try {
        await this.dedupStore.unmark(eventId);
      } catch {
        // Best-effort: if the rollback is lost, the retry is skipped as
        // duplicate and only the periodic reconciliation covers the gap.
      }
      // Failure metrics are recorded ONCE by the worker processor (the BullMQ
      // boundary) after this rethrow — never here, to avoid double counting.
      throw error;
    }
  }
}