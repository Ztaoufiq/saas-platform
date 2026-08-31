import { DataSource, EntityManager, QueryRunner } from 'typeorm';
import { TransactionContextStorage } from './transaction-context';
import { TypeOrmTransactionManager } from './transaction-manager';

describe('TypeOrmTransactionManager', () => {
  const connect = jest.fn().mockResolvedValue(undefined);
  const startTransaction = jest.fn().mockResolvedValue(undefined);
  const commitTransaction = jest.fn().mockResolvedValue(undefined);
  const rollbackTransaction = jest.fn().mockResolvedValue(undefined);
  const release = jest.fn().mockResolvedValue(undefined);

  const manager = {} as EntityManager;

  const queryRunner = {
    connect,
    startTransaction,
    commitTransaction,
    rollbackTransaction,
    release,
    manager,
  } as unknown as QueryRunner;

  const dataSource = {
    createQueryRunner: jest.fn().mockReturnValue(queryRunner),
  } as unknown as DataSource;

  const context = new TransactionContextStorage();

  beforeEach(() => {
    jest.clearAllMocks();
    dataSource.createQueryRunner = jest.fn().mockReturnValue(queryRunner);
  });

  it('runs the callback with an ambient transaction manager, commits and releases', async () => {
    const tx = new TypeOrmTransactionManager(dataSource, context);

    let ambientDuringCallback = false;
    const result = await tx.runInTransaction(async () => {
      ambientDuringCallback = context.getActiveManager() === manager;
      return 'ok';
    });

    expect(dataSource.createQueryRunner).toHaveBeenCalledTimes(1);
    expect(connect).toHaveBeenCalledTimes(1);
    expect(startTransaction).toHaveBeenCalledTimes(1);
    expect(ambientDuringCallback).toBe(true);
    expect(commitTransaction).toHaveBeenCalledTimes(1);
    expect(rollbackTransaction).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledTimes(1);
    expect(result).toBe('ok');
    // The ambient manager must not leak outside the transaction.
    expect(context.getActiveManager()).toBeUndefined();
  });

  it('rolls back and re-throws when the callback throws', async () => {
    const tx = new TypeOrmTransactionManager(dataSource, context);
    const boom = new Error('boom');

    await expect(
      tx.runInTransaction(async () => {
        throw boom;
      }),
    ).rejects.toBe(boom);

    expect(commitTransaction).not.toHaveBeenCalled();
    expect(rollbackTransaction).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
  });

  it('releases the queryRunner when startTransaction fails (no connection leak)', async () => {
    startTransaction.mockRejectedValueOnce(new Error('start failed'));
    const tx = new TypeOrmTransactionManager(dataSource, context);

    await expect(
      tx.runInTransaction(async () => 'never reached'),
    ).rejects.toThrow('start failed');

    expect(connect).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
    // No rollback: the transaction was never started.
    expect(rollbackTransaction).not.toHaveBeenCalled();
    expect(commitTransaction).not.toHaveBeenCalled();
  });

  it('releases the queryRunner when connect fails (no connection leak)', async () => {
    connect.mockRejectedValueOnce(new Error('connect failed'));
    const tx = new TypeOrmTransactionManager(dataSource, context);

    await expect(
      tx.runInTransaction(async () => 'never reached'),
    ).rejects.toThrow('connect failed');

    expect(startTransaction).not.toHaveBeenCalled();
    expect(release).toHaveBeenCalledTimes(1);
    expect(rollbackTransaction).not.toHaveBeenCalled();
  });
});
