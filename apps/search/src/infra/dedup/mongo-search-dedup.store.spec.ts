import type { Model } from 'mongoose';
import type { SearchProcessedEventRecord } from './schemas/search-processed-event.schema';
import { MongoSearchDedupStore } from './mongo-search-dedup.store';

const makeModel = (overrides: Record<string, unknown> = {}): Model<SearchProcessedEventRecord> => ({
  updateOne: jest.fn(),
  deleteOne: jest.fn(),
  ...overrides,
}) as unknown as Model<SearchProcessedEventRecord>;

describe('MongoSearchDedupStore', () => {
  it('marks a first delivery when the upsert inserts the marker', async () => {
    const model = makeModel();
    (model.updateOne as jest.Mock).mockResolvedValue({ upsertedCount: 1 });

    const store = new MongoSearchDedupStore(model);
    const firstDelivery = await store.checkAndMark('tenant-1:user.registered:ts:digest');

    expect(firstDelivery).toBe(true);
    expect(model.updateOne).toHaveBeenCalledWith(
      { eventId: 'tenant-1:user.registered:ts:digest' },
      {
        $setOnInsert: {
          eventId: 'tenant-1:user.registered:ts:digest',
          createdAt: expect.any(Date),
        },
      },
      { upsert: true },
    );
  });

  it('treats a replay as non-first delivery', async () => {
    const model = makeModel();
    (model.updateOne as jest.Mock).mockResolvedValue({ upsertedCount: 0 });

    const store = new MongoSearchDedupStore(model);
    const firstDelivery = await store.checkAndMark('event-dup');

    expect(firstDelivery).toBe(false);
  });

  it('treats an undefined upsertedCount as a replay', async () => {
    const model = makeModel();
    (model.updateOne as jest.Mock).mockResolvedValue({});

    const store = new MongoSearchDedupStore(model);
    const firstDelivery = await store.checkAndMark('event-undefined-count');

    expect(firstDelivery).toBe(false);
  });

  it('unmarks an event (best-effort rollback)', async () => {
    const model = makeModel();
    (model.deleteOne as jest.Mock).mockResolvedValue({ deletedCount: 1 });

    const store = new MongoSearchDedupStore(model);
    await store.unmark('event-rollback');

    expect(model.deleteOne).toHaveBeenCalledWith({ eventId: 'event-rollback' });
  });
});