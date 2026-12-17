import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import type { SESv2Client } from '@aws-sdk/client-sesv2';
import { QUEUES } from '@saas/shared';
import { AUDIT_GATEWAY } from '../../core/application/ports/audit-gateway';
import { DOMAIN_EVENT_PUBLISHER } from '../../core/application/ports/domain-event-publisher';
import { EMAIL_QUEUE } from '../../core/application/ports/email-queue';
import { EMAIL_SENDER } from '../../core/application/ports/email-sender';
import { AwsModule } from '../aws/aws.module';
import { AWS_SES_CLIENT } from '../aws/aws.tokens';
import { createEmailSender } from '../email/email-sender.factory';
import { OutboxPublisher } from '../outbox/outbox-publisher';
import { OutboxRelayProcessor } from '../outbox/outbox-relay.processor';
import { BullMqAuditGateway } from './audit.gateway';
import { buildBullRootOptions } from './bullmq-root-options';
import { BullMqQueueDepthMonitor } from './bullmq-queue-depth.monitor';
import { createConsumerWorkerProviders } from './consumer-workers';
import { BullMqEventFanout, DOMAIN_EVENT_FANOUT } from './domain-event.fanout';
import { BullMqEmailQueue } from './email.queue';
import { EventsProcessor } from './events.processor';

@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => buildBullRootOptions(config),
    }),
    BullModule.registerQueue({ name: QUEUES.AUDIT }),
    BullModule.registerQueue({ name: QUEUES.EMAIL }),
    BullModule.registerQueue({ name: QUEUES.EVENTS }),
    BullModule.registerQueue({ name: QUEUES.N8N }),
    BullModule.registerQueue({ name: QUEUES.SEARCH }),
    BullModule.registerQueue({ name: QUEUES.OUTBOX }),
    AwsModule,
  ],
  providers: [
    EventsProcessor,
    OutboxRelayProcessor,
    BullMqQueueDepthMonitor,
    { provide: DOMAIN_EVENT_FANOUT, useClass: BullMqEventFanout },
    { provide: EMAIL_QUEUE, useClass: BullMqEmailQueue },
    { provide: AUDIT_GATEWAY, useClass: BullMqAuditGateway },
    {
      provide: EMAIL_SENDER,
      useFactory: (config: ConfigService, sesClient: SESv2Client) =>
        createEmailSender(config, { sesClient }),
      inject: [ConfigService, AWS_SES_CLIENT],
    },
    { provide: DOMAIN_EVENT_PUBLISHER, useClass: OutboxPublisher },
    // audit/email consuming workers: real WorkerHost only when WORKERS_ENABLED,
    // otherwise a DisabledConsumerWorker so the HTTP API never boots them.
    ...createConsumerWorkerProviders(),
  ],
  exports: [BullModule, EMAIL_QUEUE, AUDIT_GATEWAY, DOMAIN_EVENT_PUBLISHER],
})
export class QueueModule {}
