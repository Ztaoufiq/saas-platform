import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { QUEUES } from '@saas/shared';
import { AUDIT_GATEWAY } from '../../core/application/ports/audit-gateway';
import { DOMAIN_EVENT_PUBLISHER } from '../../core/application/ports/domain-event-publisher';
import { EMAIL_QUEUE } from '../../core/application/ports/email-queue';
import { EMAIL_SENDER } from '../../core/application/ports/email-sender';
import { OutboxPublisher } from '../outbox/outbox-publisher';
import { OutboxRelayProcessor } from '../outbox/outbox-relay.processor';
import { LoggerEmailSender } from '../email/logger-email.sender';
import { SmtpEmailSender } from '../email/smtp-email.sender';
import { AuditProcessor } from './audit.processor';
import { BullMqAuditGateway } from './audit.gateway';
import { BullMqEventFanout } from './domain-event.fanout';
import { EmailProcessor } from './email.processor';
import { BullMqEmailQueue } from './email.queue';
import { EventsProcessor } from './events.processor';

@Module({
  imports: [
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        connection: {
          host: config.get<string>('redis.host', 'localhost'),
          port: config.get<number>('redis.port', 6379),
        },
      }),
    }),
    BullModule.registerQueue({ name: QUEUES.AUDIT }),
    BullModule.registerQueue({ name: QUEUES.EMAIL }),
    BullModule.registerQueue({ name: QUEUES.EVENTS }),
    BullModule.registerQueue({ name: QUEUES.N8N }),
    BullModule.registerQueue({ name: QUEUES.OUTBOX }),
  ],
  providers: [
    AuditProcessor,
    EmailProcessor,
    EventsProcessor,
    OutboxRelayProcessor,
    BullMqEventFanout,
    { provide: EMAIL_QUEUE, useClass: BullMqEmailQueue },
    { provide: AUDIT_GATEWAY, useClass: BullMqAuditGateway },
    {
      provide: EMAIL_SENDER,
      useFactory: (config: ConfigService) => {
        const smtpHost = config.get<string>('email.smtp.host');
        if (smtpHost) {
          return new SmtpEmailSender(config);
        }
        return new LoggerEmailSender();
      },
      inject: [ConfigService],
    },
    { provide: DOMAIN_EVENT_PUBLISHER, useClass: OutboxPublisher },
  ],
  exports: [BullModule, EMAIL_QUEUE, AUDIT_GATEWAY, DOMAIN_EVENT_PUBLISHER],
})
export class QueueModule {}
