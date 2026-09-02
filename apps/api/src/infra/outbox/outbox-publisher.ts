import { Inject, Injectable, Logger } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import {
  CORRELATION_CONTEXT,
  type CorrelationContext,
} from '../../core/application/ports/correlation-context';
import type {
  DomainEvent,
  DomainEventPublisher,
} from '../../core/application/ports/domain-event-publisher';
import type { OutboxRepository } from '../../core/application/ports/outbox.repository';
import { OUTBOX_REPOSITORY } from '../../core/application/ports/outbox.repository';
import { OutboxEntry } from '../../core/domain/outbox-entry.entity';

/**
 * Durability-first implementation of the DomainEventPublisher port.
 *
 * Instead of dispatching the event directly to Redis (best-effort), it writes
 * a single PENDING OutboxEntry to the PostgreSQL outbox table, which is the
 * source of truth. The outbox relay worker is then responsible for the actual
 * fan-out to the `events`/`n8n` queues and for marking the entry processed.
 * This guarantees at-least-once delivery even if the process crashes between
 * persisting the business entity and publishing the event to Redis.
 */
@Injectable()
export class OutboxPublisher implements DomainEventPublisher {
  private readonly logger = new Logger(OutboxPublisher.name);

  constructor(
    @Inject(OUTBOX_REPOSITORY)
    private readonly outboxRepository: OutboxRepository,
    @Inject(CORRELATION_CONTEXT)
    private readonly correlationContext: CorrelationContext,
  ) {}

  async publish(event: DomainEvent): Promise<void> {
    if (
      event.payload === null ||
      typeof event.payload !== 'object' ||
      Array.isArray(event.payload) ||
      Object.keys(event.payload).length === 0
    ) {
      this.logger.warn({
        message: 'Outbox publisher skipping event with empty or invalid payload',
        tenantId: event.tenantId,
        type: event.type,
      });
      return;
    }

    const correlationId = this.correlationContext.getCorrelationId() ?? null;

    const entry = OutboxEntry.create({
      id: randomUUID(),
      tenantId: event.tenantId,
      type: event.type,
      payload: event.payload,
      occurredAt: new Date(event.occurredAt),
      correlationId,
    });

    await this.outboxRepository.save([entry]);

    this.logger.log({
      message: 'Domain event appended to outbox',
      entryId: entry.id,
      type: entry.type,
      tenantId: entry.tenantId,
      occurredAt: entry.occurredAt.toISOString(),
      correlationId: entry.correlationId ?? undefined,
    });
  }
}
