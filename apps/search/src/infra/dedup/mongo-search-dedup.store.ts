import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import type { Model } from 'mongoose';
import type { SearchDedupStore } from '../../core/application/ports/search-dedup.store';
import {
  SEARCH_PROCESSED_EVENT_MODEL,
  type SearchProcessedEventRecord,
} from './schemas/search-processed-event.schema';

/**
 * Mongo-backed dedup store for the search worker (collection
 * `search_processed_events`).
 *
 * `checkAndMark` is a single atomic upsert: exactly one caller wins the
 * `upsertedCount === 1` result, the others observe a replay. The marker is
 * written with an explicit `createdAt` so the schema TTL index can expire it.
 */
@Injectable()
export class MongoSearchDedupStore implements SearchDedupStore {
  constructor(
    @InjectModel(SEARCH_PROCESSED_EVENT_MODEL)
    private readonly model: Model<SearchProcessedEventRecord>,
  ) {}

  async checkAndMark(eventId: string): Promise<boolean> {
    const result = await this.model.updateOne(
      { eventId },
      { $setOnInsert: { eventId, createdAt: new Date() } },
      { upsert: true },
    );
    return (result.upsertedCount ?? 0) >= 1;
  }

  async unmark(eventId: string): Promise<void> {
    await this.model.deleteOne({ eventId });
  }
}