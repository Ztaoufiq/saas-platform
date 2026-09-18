import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type { OutboxRepository } from '../../../core/application/ports/outbox.repository';
import {
  OutboxEntry,
  OutboxStatus,
} from '../../../core/domain/outbox-entry.entity';
import { OutboxEntity } from './outbox.entity';
import { TransactionContextStorage } from './transaction-context';

@Injectable()
export class TypeOrmOutboxRepository implements OutboxRepository {
  constructor(
    @InjectRepository(OutboxEntity)
    private readonly repo: Repository<OutboxEntity>,
    @Inject(TransactionContextStorage)
    private readonly context: TransactionContextStorage,
  ) {}

  private manager(): Repository<OutboxEntity> {
    const active = this.context.getActiveManager();
    return active ? active.getRepository(OutboxEntity) : this.repo;
  }

  async save(entries: OutboxEntry[]): Promise<void> {
    if (entries.length === 0) {
      return;
    }
    const manager = this.manager();
    await manager.save(entries.map((entry) => this.toEntity(entry)));
  }

  /**
   * Atomically claims a batch of PENDING entries eligible for (re)delivery.
   *
   * The claim runs inside a short, dedicated transaction: PostgreSQL requires
   * an open transaction for a pessimistic `FOR UPDATE` lock. Only the locking
   * SELECT is wrapped — processing, fan-out and the subsequent
   * `markProcessed`/`markRetry` updates stay outside this transaction. Note: if
   * `findPending` were ever called inside an ambient `runInTransaction`
   * transaction, `manager.transaction()` would create a SAVEPOINT instead of a
   * flat transaction — keep this claim call transaction-free.
   *
   * Multi-instance safety: `FOR UPDATE SKIP LOCKED` makes two concurrent relay
   * workers never select the same row — the first worker locks a row, the
   * second skips it. This prevents duplicate fan-out from simultaneous claims
   * across pods (the second claimer skips locked rows); a later tick may still
   * re-claim a PENDING entry while its processing/fan-out is in flight because
   * the lock is released at the end of the SELECT. At-least-once is preserved;
   * exact-once is not guaranteed. Only entries with `attempts < maxAttempts`
   * are picked; dead-lettered (FAILED) entries are excluded.
   */
  async findPending(limit: number, maxAttempts: number): Promise<OutboxEntry[]> {
    const manager = this.manager();
    const rows = await manager.manager.transaction(async (txManager) =>
      txManager
        .createQueryBuilder(OutboxEntity, 'outbox')
        .where('outbox.status = :status', { status: OutboxStatus.Pending })
        .andWhere('outbox.attempts < :maxAttempts', { maxAttempts })
        .orderBy('outbox.createdAt', 'ASC')
        .addOrderBy('outbox.id', 'ASC')
        .take(limit)
        .setLock('pessimistic_write')
        .setOnLocked('skip_locked')
        .getMany(),
    );
    return rows.map((row) => this.toDomain(row));
  }

  async markProcessed(id: string, tenantId: string): Promise<void> {
    await this.manager().update(
      { id, tenantId },
      {
        status: OutboxStatus.Processed,
        processedAt: new Date(),
        lastError: null,
      },
    );
  }

  async markRetry(
    id: string,
    tenantId: string,
    error: string,
    maxAttempts: number,
  ): Promise<void> {
    const manager = this.manager();
    const existing = await manager.findOne({ where: { id, tenantId } });
    const attempts = existing ? existing.attempts + 1 : 1;
    const deadLettered = attempts >= maxAttempts;

    await manager.update(
      { id, tenantId },
      {
        status: deadLettered ? OutboxStatus.Failed : OutboxStatus.Pending,
        attempts,
        lastError: error,
        processedAt: null,
      },
    );
  }

  private toDomain(row: OutboxEntity): OutboxEntry {
    return OutboxEntry.create({
      id: row.id,
      tenantId: row.tenantId,
      type: row.type as OutboxEntry['type'],
      payload: row.payload,
      occurredAt: row.occurredAt,
      status: row.status,
      attempts: row.attempts,
      lastError: row.lastError,
      processedAt: row.processedAt,
      createdAt: row.createdAt,
      correlationId: row.correlationId,
    });
  }

  private toEntity(entry: OutboxEntry): OutboxEntity {
    const entity = new OutboxEntity();
    entity.id = entry.id;
    entity.tenantId = entry.tenantId;
    entity.type = entry.type as string;
    entity.payload = entry.payload;
    entity.occurredAt = entry.occurredAt;
    entity.status = entry.status;
    entity.attempts = entry.attempts;
    entity.lastError = entry.lastError;
    entity.processedAt = entry.processedAt;
    entity.correlationId = entry.correlationId;
    entity.createdAt = entry.createdAt;
    return entity;
  }
}