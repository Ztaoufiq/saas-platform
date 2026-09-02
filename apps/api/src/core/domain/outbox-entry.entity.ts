import type { DomainEventType } from './domain-event';
import type { TenantId } from './tenant.entity';

export enum OutboxStatus {
  Pending = 'PENDING',
  Processed = 'PROCESSED',
  Failed = 'FAILED',
}

export type OutboxId = string;

export class OutboxEntry {
  private constructor(
    public readonly id: OutboxId,
    public readonly tenantId: TenantId,
    public readonly type: DomainEventType,
    public readonly payload: Record<string, unknown>,
    public readonly occurredAt: Date,
    public readonly status: OutboxStatus,
    public readonly attempts: number,
    public readonly lastError: string | null,
    public readonly processedAt: Date | null,
    public readonly createdAt: Date,
    public readonly correlationId: string | null,
  ) {}

  static create(props: {
    id: OutboxId;
    tenantId: TenantId;
    type: DomainEventType;
    payload: Record<string, unknown>;
    occurredAt: Date;
    status?: OutboxStatus;
    attempts?: number;
    lastError?: string | null;
    processedAt?: Date | null;
    createdAt?: Date;
    correlationId?: string | null;
  }): OutboxEntry {
    const now = new Date();
    return new OutboxEntry(
      props.id,
      props.tenantId,
      props.type,
      props.payload,
      props.occurredAt,
      props.status ?? OutboxStatus.Pending,
      props.attempts ?? 0,
      props.lastError ?? null,
      props.processedAt ?? null,
      props.createdAt ?? now,
      props.correlationId ?? null,
    );
  }
}
