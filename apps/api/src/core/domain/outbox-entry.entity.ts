import { AggregateRoot } from './aggregate-root';
import type { DomainEventType } from './domain-event';
import type { TenantId } from './tenant.entity';

export const OutboxStatus = {
  Pending: 'PENDING',
  Processed: 'PROCESSED',
  Failed: 'FAILED',
  DeadLetter: 'DEAD_LETTER',
} as const;

export type OutboxStatus = (typeof OutboxStatus)[keyof typeof OutboxStatus];

export type OutboxId = string;

export const DEFAULT_OUTBOX_MAX_ATTEMPTS = 5;

const MAX_LAST_ERROR_LENGTH = 500;
const FALLBACK_FAILURE_REASON = 'delivery failed';

/**
 * Technical outbox aggregate. It is not part of the business domain (it carries
 * opaque payloads for any tenant) and intentionally emits no domain event, but
 * it owns the delivery state machine: the consumer only asks the aggregate to
 * transition and persists the result.
 */
export class OutboxEntry extends AggregateRoot {
  private constructor(
    public readonly id: OutboxId,
    public readonly tenantId: TenantId,
    public readonly type: DomainEventType,
    public readonly payload: Record<string, unknown>,
    public readonly occurredAt: Date,
    public status: OutboxStatus,
    public attempts: number,
    public lastError: string | null,
    public processedAt: Date | null,
    public readonly maxAttempts: number,
    public readonly createdAt: Date,
    public updatedAt: Date,
    public version: number,
    public readonly correlationId: string | null,
  ) {
    super();
  }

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
    maxAttempts?: number;
    createdAt?: Date;
    updatedAt?: Date;
    version?: number;
    correlationId?: string | null;
  }): OutboxEntry {
    const now = new Date();
    const createdAt = props.createdAt ?? now;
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
      props.maxAttempts ?? DEFAULT_OUTBOX_MAX_ATTEMPTS,
      createdAt,
      props.updatedAt ?? createdAt,
      props.version ?? 0,
      props.correlationId ?? null,
    );
  }

  /**
   * Idempotent: a re-delivered entry that is already PROCESSED is a no-op.
   */
  markProcessed(now: Date = new Date()): void {
    if (this.status === OutboxStatus.Processed) {
      return;
    }
    this.status = OutboxStatus.Processed;
    this.processedAt = now;
    this.lastError = null;
    this.updatedAt = now;
  }

  /**
   * Records a failed delivery attempt. Below the threshold the entry stays
   * PENDING so a future relay tick replays it; at the threshold it is
   * dead-lettered.
   */
  recordFailure(
    reason?: string,
    maxAttempts: number = this.maxAttempts,
    now: Date = new Date(),
  ): void {
    if (this.status === OutboxStatus.Processed) {
      return;
    }
    this.attempts += 1;
    this.lastError = reason
      ? reason.slice(0, MAX_LAST_ERROR_LENGTH)
      : FALLBACK_FAILURE_REASON;
    this.processedAt = null;
    this.updatedAt = now;
    this.status =
      this.attempts >= maxAttempts
        ? OutboxStatus.DeadLetter
        : OutboxStatus.Pending;
  }

  isEligible(maxAttempts: number = this.maxAttempts): boolean {
    return this.status === OutboxStatus.Pending && this.attempts < maxAttempts;
  }
}
