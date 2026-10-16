import type { OutboxEntry } from '../../domain/outbox-entry.entity';

export interface OutboxRepository {
  save(entry: OutboxEntry): Promise<OutboxEntry>;
  save(entries: OutboxEntry[]): Promise<void>;
  findPending(limit: number, maxAttempts: number): Promise<OutboxEntry[]>;
  markProcessed(id: string, tenantId: string): Promise<void>;
  markRetry(id: string, tenantId: string, error: string, maxAttempts: number): Promise<void>;
}

export const OUTBOX_REPOSITORY = Symbol('OUTBOX_REPOSITORY');
