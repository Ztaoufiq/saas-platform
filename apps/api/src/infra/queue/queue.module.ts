import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { QUEUES } from '@saas/shared';
import { AUDIT_GATEWAY } from '../../core/application/ports/audit-gateway';
import { EMAIL_QUEUE } from '../../core/application/ports/email-queue';
import { EMAIL_SENDER } from '../../core/application/ports/email-sender';
import { LoggerEmailSender } from '../email/logger-email.sender';
import { AuditProcessor } from './audit.processor';
import { BullMqAuditGateway } from './audit.gateway';
import { EmailProcessor } from './email.processor';
import { BullMqEmailQueue } from './email.queue';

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
  ],
  providers: [
    AuditProcessor,
    EmailProcessor,
    { provide: EMAIL_QUEUE, useClass: BullMqEmailQueue },
    { provide: AUDIT_GATEWAY, useClass: BullMqAuditGateway },
    { provide: EMAIL_SENDER, useClass: LoggerEmailSender },
  ],
  exports: [BullModule, EMAIL_QUEUE, AUDIT_GATEWAY],
})
export class QueueModule {}
