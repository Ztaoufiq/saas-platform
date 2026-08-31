import { Inject, Injectable } from '@nestjs/common';
import { DataSource, QueryRunner } from 'typeorm';
import type {
  TransactionContext,
  TransactionManager,
} from '../../../core/application/ports/transaction-manager';
import { TransactionContextStorage } from './transaction-context';

/**
 * TypeORM implementation of the `TRANSACTION_MANAGER` port.
 *
 * Each invocation acquires a dedicated QueryRunner, starts a transaction and
 * exposes the runner's EntityManager to the injected callback via
 * `TransactionContextStorage`. Because the ambient manager is in scope for the
 * whole callback, any repository (business entity or outbox) that resolves its
 * manager through the storage participates in this single transaction. On
 * success the transaction is committed; on error it is rolled back and the
 * runner released in all cases.
 */
@Injectable()
export class TypeOrmTransactionManager implements TransactionManager {
  constructor(
    private readonly dataSource: DataSource,
    @Inject(TransactionContextStorage)
    private readonly context: TransactionContextStorage,
  ) {}

  async runInTransaction<T>(
    fn: (tx: TransactionContext) => Promise<T>,
  ): Promise<T> {
    const queryRunner: QueryRunner = this.dataSource.createQueryRunner();
    try {
      await queryRunner.connect();
      await queryRunner.startTransaction();
      try {
        const result = await this.context.runWithManager(
          queryRunner.manager,
          () => fn({}),
        );
        await queryRunner.commitTransaction();
        return result;
      } catch (error) {
        await queryRunner.rollbackTransaction();
        throw error;
      }
    } finally {
      // release() is always attempted — even if connect() or startTransaction()
      // failed — to guarantee the QueryRunner is returned to the pool and never
      // leaks a connection.
      await queryRunner.release();
    }
  }
}
