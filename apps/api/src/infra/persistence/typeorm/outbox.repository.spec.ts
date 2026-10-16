import { EntityManager, Repository } from 'typeorm';
import {
  ConflictError,
  NotFoundError,
} from '../../../core/errors/domain-error';
import {
  OutboxEntry,
  OutboxStatus,
} from '../../../core/domain/outbox-entry.entity';
import { TypeOrmOutboxRepository } from './outbox.repository';
import { OutboxEntity } from './outbox.entity';
import { TransactionContextStorage } from './transaction-context';

const baseRow = (overrides: Partial<OutboxEntity> = {}): OutboxEntity =>
  ({
    id: 'entry-1',
    tenantId: 'tenant-1',
    type: 'user.registered',
    payload: { userId: 'user-1' },
    occurredAt: new Date('2026-08-26T10:00:00.000Z'),
    status: OutboxStatus.Pending,
    attempts: 0,
    lastError: null,
    processedAt: null,
    correlationId: null,
    createdAt: new Date('2026-08-26T10:00:00.000Z'),
    updatedAt: new Date('2026-08-26T10:00:00.000Z'),
    version: 1,
    ...overrides,
  }) as OutboxEntity;

describe('TypeOrmOutboxRepository', () => {
  let repo: TypeOrmOutboxRepository;
  const context = new TransactionContextStorage();

  const save = jest.fn();
  const update = jest.fn();
  const findOne = jest.fn();
  const createQueryBuilder = jest.fn();

  const txManager = { createQueryBuilder } as {
    createQueryBuilder: typeof createQueryBuilder;
  };
  const transaction = jest.fn(
    async (fn: (em: typeof txManager) => Promise<unknown>) => fn(txManager),
  );

  const typeormRepo = {
    save,
    update,
    findOne,
    createQueryBuilder,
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

  describe('save (bulk, publisher path)', () => {
    it('persists new entries with version 1', async () => {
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
      expect(saved[0]?.version).toBe(1);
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
      const ambient = {
        getRepository: jest.fn().mockReturnValue(txRepo),
      } as unknown as EntityManager;

      const result = await context.runWithManager(ambient, () =>
        repo.save([entry]),
      );
      expect(result).toBeUndefined();
      expect(txSave).toHaveBeenCalledTimes(1);
      expect(save).not.toHaveBeenCalled();
    });
  });

  describe('save (single entity, optimistic lock)', () => {
    it('inserts a version 0 aggregate as version 1 and returns the reloaded domain', async () => {
      save.mockResolvedValue([{}]);
      findOne.mockResolvedValue(baseRow({ version: 1 }));

      const result = await repo.save(entry);

      expect(save).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'entry-1', version: 1 }),
      );
      expect(findOne).toHaveBeenCalledWith({
        where: { id: 'entry-1', tenantId: 'tenant-1' },
      });
      expect(result).toBeInstanceOf(OutboxEntry);
      expect(result.version).toBe(1);
    });

    it('updates with a tenant + version scoped criteria and bumps the version', async () => {
      const existing = OutboxEntry.create({
        id: 'entry-1',
        tenantId: 'tenant-1',
        type: 'user.registered',
        payload: {},
        occurredAt: new Date(),
        version: 2,
      });
      update.mockResolvedValue({ affected: 1 });
      findOne.mockResolvedValue(baseRow({ version: 3 }));

      const result = await repo.save(existing);

      expect(update).toHaveBeenCalledWith(
        { id: 'entry-1', tenantId: 'tenant-1', version: 2 },
        expect.objectContaining({ version: 3 }),
      );
      expect(result.version).toBe(3);
    });

    it('fails closed with ConflictError when the optimistic lock does not match', async () => {
      const existing = OutboxEntry.create({
        id: 'entry-1',
        tenantId: 'tenant-1',
        type: 'user.registered',
        payload: {},
        occurredAt: new Date(),
        version: 2,
      });
      update.mockResolvedValue({ affected: 0 });

      await expect(repo.save(existing)).rejects.toBeInstanceOf(ConflictError);
      await expect(repo.save(existing)).rejects.toMatchObject({
        code: 'OUTBOX.CONFLICT',
      });
      expect(findOne).not.toHaveBeenCalled();
    });

    it('throws NotFoundError when the reloaded row is missing', async () => {
      const existing = OutboxEntry.create({
        id: 'entry-1',
        tenantId: 'tenant-1',
        type: 'user.registered',
        payload: {},
        occurredAt: new Date(),
        version: 2,
      });
      update.mockResolvedValue({ affected: 1 });
      findOne.mockResolvedValue(null);

      await expect(repo.save(existing)).rejects.toBeInstanceOf(NotFoundError);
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
        getMany: jest.fn().mockResolvedValue([baseRow()]),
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
      expect(result[0]?.version).toBe(1);
    });
  });

  describe('markProcessed', () => {
    it('loads the aggregate, marks it PROCESSED and persists via the version lock', async () => {
      findOne.mockResolvedValue(baseRow({ version: 2 }));
      update.mockResolvedValue({ affected: 1 });

      await repo.markProcessed('entry-1', 'tenant-1');

      expect(findOne).toHaveBeenCalledWith({
        where: { id: 'entry-1', tenantId: 'tenant-1' },
      });
      expect(update).toHaveBeenCalledWith(
        { id: 'entry-1', tenantId: 'tenant-1', version: 2 },
        expect.objectContaining({
          status: OutboxStatus.Processed,
          lastError: null,
          processedAt: expect.any(Date),
          version: 3,
        }),
      );
    });

    it('is a no-op when the entry is not found', async () => {
      findOne.mockResolvedValue(null);
      await repo.markProcessed('entry-1', 'tenant-1');
      expect(update).not.toHaveBeenCalled();
    });
  });

  describe('markRetry', () => {
    it('increments attempts and stays PENDING when attempts < maxAttempts', async () => {
      findOne.mockResolvedValue(baseRow({ attempts: 1, version: 2 }));
      update.mockResolvedValue({ affected: 1 });

      await repo.markRetry('entry-1', 'tenant-1', 'boom', 5);

      expect(findOne).toHaveBeenCalledWith({
        where: { id: 'entry-1', tenantId: 'tenant-1' },
      });
      expect(update).toHaveBeenCalledWith(
        { id: 'entry-1', tenantId: 'tenant-1', version: 2 },
        expect.objectContaining({
          status: OutboxStatus.Pending,
          attempts: 2,
          lastError: 'boom',
          processedAt: null,
          version: 3,
        }),
      );
    });

    it('dead-letters when attempts reach maxAttempts', async () => {
      findOne.mockResolvedValue(baseRow({ attempts: 4, version: 2 }));
      update.mockResolvedValue({ affected: 1 });

      await repo.markRetry('entry-1', 'tenant-1', 'boom', 5);

      expect(update).toHaveBeenCalledWith(
        { id: 'entry-1', tenantId: 'tenant-1', version: 2 },
        expect.objectContaining({
          status: OutboxStatus.DeadLetter,
          attempts: 5,
          lastError: 'boom',
        }),
      );
    });

    it('is a no-op when the entry is not found', async () => {
      findOne.mockResolvedValue(null);
      await repo.markRetry('entry-1', 'tenant-1', 'boom', 5);
      expect(update).not.toHaveBeenCalled();
    });
  });
});
