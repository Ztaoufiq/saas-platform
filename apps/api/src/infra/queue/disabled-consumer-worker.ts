import { Injectable } from '@nestjs/common';

/**
 * Placeholder injected where a consuming worker would be registered when
 * WORKERS_ENABLED=false. It deliberately does NOT extend WorkerHost, so Nest
 * never boots any BullMQ worker through it. This lets the separate worker
 * process own consumption of the audit/email queues while the HTTP API keeps
 * enqueuing jobs (EMAIL_QUEUE / AUDIT_GATEWAY remain provided).
 */
@Injectable()
export class DisabledConsumerWorker {}