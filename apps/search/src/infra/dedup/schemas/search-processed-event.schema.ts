import { Schema } from 'mongoose';

export const SEARCH_PROCESSED_EVENT_MODEL = 'SearchProcessedEvent';

export interface SearchProcessedEventRecord {
  eventId: string;
  /**
   * Set deterministically by the store on insert ($setOnInsert), NOT by
   * mongoose timestamps, so the TTL index below never depends on the driver's
   * timestamp conventions for upserts.
   */
  createdAt?: Date;
}

/**
 * Factory-based schema so the TTL (SEARCH_DEDUP_TTL_SECONDS) comes from the
 * configuration at module wiring time. The `eventId` unique index guarantees
 * atomic first-wins semantics with a single upsert; the TTL bounds the
 * crash-window between checkAndMark and the Elasticsearch upsert.
 */
export function createSearchProcessedEventSchema(
  ttlSeconds: number,
): Schema<SearchProcessedEventRecord> {
  const schema = new Schema<SearchProcessedEventRecord>(
    {
      eventId: { type: String, required: true },
    },
    {
      collection: 'search_processed_events',
    },
  );

  schema.index({ eventId: 1 }, { unique: true });
  schema.index({ createdAt: 1 }, { expireAfterSeconds: ttlSeconds });

  return schema;
}