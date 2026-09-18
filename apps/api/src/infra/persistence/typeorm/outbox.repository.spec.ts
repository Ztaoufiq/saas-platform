import { EntityManager, Repository } from 'typeorm';
import { OutboxEntry, OutboxStatus } from '../../../core/domain/outbox-entry.entity';
import { TypeOrmOutboxRepository } from './outbox.repository';
import { OutboxEntity } from './outbox.entity';
import { TransactionContextStorage } from './transaction-context';

describe('TypeOrmOutboxRepository', () => {
  let repo: TypeOrmOutboxRepository;
  const context = new TransactionContextStorage();

  const save = jest.fn();
  const find = jest.fn();
  const createQueryBuilder = jest.fn();
  const update = jest.fn();
  const findOne = jest.fn();

  const txManager = { createQueryBuilder } as {
    createQueryBuilder: typeof createQueryBuilder;
  };
  const transaction = jest.fn(
    async (fn: (em: typeof txManager) => Promise<unknown>) => fn(txManager),
  );

  const typeormRepo = {
    save,
    find,
    createQueryBuilder,
    update,
    findOne,
    manager: { transaction },
  } as unknown as Repository<OutboxEntity>;

  beforeEach(() => {
    jest.clearAllMocks();
    repo = new TypeOrmOutboxRepository(typeormRepo, context);
  });

  const entry = OutboxEntry.create({
    id: 'entry-1',
    tenantId: 'tenant-1',
    type: 'user.registered',
    payload: { userId: 'user-1' },
    occurredAt: new Date('2026-08-26T10:00:00.000Z'),
  });

  const correlatedEntry = OutboxEntry.create({
    id: 'entry-corr',
    tenantId: 'tenant-1',
    type: 'project.created',
    payload: { projectId: 'p-1' },
    occurredAt: new Date('2026-08-26T10:00:00.000Z'),
    correlationId: 'corr-roundtrip',
  });

  describe('save', () => {
    it('persists the entries via the TypeORM repository', async () => {
      save.mockResolvedValue([{}]);
      await repo.save([entry]);
      expect(save).toHaveBeenCalledTimes(1);
      const saved = save.mock.calls[0]?.[0] as OutboxEntity[];
      expect(saved[0]?.id).toBe('entry-1');
      expect(saved[0]?.tenantId).toBe('tenant-1');
      expect(saved[0]?.type).toBe('user.registered');
      expect(saved[0]?.payload).toEqual({ userId: 'user-1' });
      expect(saved[0]?.status).toBe(OutboxStatus.Pending);
      expect(saved[0]?.correlationId).toBeNull();
    });

    it('maps the correlationId to the persisted entity (round-trip save)', async () => {
      save.mockResolvedValue([{}]);
      await repo.save([correlatedEntry]);
      const saved = save.mock.calls[0]?.[0] as OutboxEntity[];
      expect(saved[0]?.correlationId).toBe('corr-roundtrip');
    });

    it('does nothing when entries array is empty', async () => {
      await repo.save([]);
      expect(save).not.toHaveBeenCalled();
    });

    it('uses the ambient transaction manager when a transaction is active', async () => {
      const txSave = jest.fn().mockResolvedValue([{}]);
      const txRepo = { save: txSave } as unknown as Repository<OutboxEntity>;
      const txManager = {
        getRepository: jest.fn().mockReturnValue(txRepo),
      } as unknown as EntityManager;

      const result = await context.runWithManager(txManager, () =>
        repo.save([entry]),
      );
      expect(result).toBeUndefined();
      expect(txSave).toHaveBeenCalledTimes(1);
      expect(save).not.toHaveBeenCalled();
    });
  });

  describe('findPending', () => {
    it('filters by PENDING status and attempts < maxAttempts, orders by createdAt ASC', async () => {
      const qb = {
        where: jest.fn().mockReturnThis(),
        andWhere: jest.fn().mockReturnThis(),
        orderBy: jest.fn().mockReturnThis(),
        addOrderBy: jest.fn().mockReturnThis(),
        take: jest.fn().mockReturnThis(),
        setLock: jest.fn().mockReturnThis(),
        setOnLocked: jest.fn().mockReturnThis(),
        getMany: jest.fn().mockResolvedValue([
          {
            id: 'entry-1',
            tenantId: 'tenant-1',
            type: 'user.registered',
            payload: {},
            occurredAt: new Date(),
            status: OutboxStatus.Pending,
            attempts: 0,
            lastError: null,
            processedAt: null,
            correlationId: 'corr-roundtrip',
            createdAt: new Date(),
          },
        ]),
      };
      createQueryBuilder.mockReturnValue(qb);

      const result = await repo.findPending(50, 5);

      expect(createQueryBuilder).toHaveBeenCalledWith(OutboxEntity, 'outbox');
      expect(qb.where).toHaveBeenCalledWith('outbox.status = :status', {
        status: OutboxStatus.Pending,
      });
      expect(qb.andWhere).toHaveBeenCalledWith('outbox.attempts < :maxAttempts', {
        maxAttempts: 5,
      });
      expect(qb.orderBy).toHaveBeenCalledWith('outbox.createdAt', 'ASC');
      expect(qb.addOrderBy).toHaveBeenCalledWith('outbox.id', 'ASC');
      expect(qb.take).toHaveBeenCalledWith(50);
      expect(qb.setLock).toHaveBeenCalledWith('pessimistic_write');
      expect(qb.setOnLocked).toHaveBeenCalledWith('skip_locked');
      expect(transaction).toHaveBeenCalledTimes(1);
      expect(result).toHaveLength(1);
      expect(result[0]?.id).toBe('entry-1');
      expect(result[0]?.correlationId).toBe('corr-roundtrip');
    });
  });

  describe('markProcessed', () => {
    it('updates status to PROCESSED and clears lastError, filtered by tenantId', async () => {
      update.mockResolvedValue(undefined);
      await repo.markProcessed('entry-1', 'tenant-1');
      expect(update).toHaveBeenCalledWith(
        { id: 'entry-1', tenantId: 'tenant-1' },
        {
          status: OutboxStatus.Processed,
          processedAt: expect.any(Date),
          lastError: null,
        },
      );
    });
  });

  describe('markRetry', () => {
    it('increments attempts and stays PENDING when attempts < maxAttempts', async () => {
      findOne.mockResolvedValue({ attempts: 1 });
      update.mockResolvedValue(undefined);
      await repo.markRetry('entry-1', 'tenant-1', 'boom', 5);
      expect(findOne).toHaveBeenCalledWith({
        where: { id: 'entry-1', tenantId: 'tenant-1' },
      });
      expect(update).toHaveBeenCalledWith(
        { id: 'entry-1', tenantId: 'tenant-1' },
        {
          status: OutboxStatus.Pending,
          attempts: 2,
          lastError: 'boom',
          processedAt: null,
        },
      );
    });

    it('dead-letters to FAILED when attempts >= maxAttempts', async () => {
      findOne.mockResolvedValue({ attempts: 4 });
      update.mockResolvedValue(undefined);
      await repo.markRetry('entry-1', 'tenant-1', 'boom', 5);
      expect(update).toHaveBeenCalledWith(
        { id: 'entry-1', tenantId: 'tenant-1' },
        {
          status: OutboxStatus.Failed,
          attempts: 5,
          lastError: 'boom',
          processedAt: null,
        },
      );
    });

    it('starts at attempt 1 when the entry is not found', async () => {
      findOne.mockResolvedValue(null);
      update.mockResolvedValue(undefined);
      await repo.markRetry('entry-1', 'tenant-1', 'boom', 5);
      expect(update).toHaveBeenCalledWith(
        { id: 'entry-1', tenantId: 'tenant-1' },
        {
          status: OutboxStatus.Pending,
          attempts: 1,
          lastError: 'boom',
          processedAt: null,
        },
      );
    });
  });
});
