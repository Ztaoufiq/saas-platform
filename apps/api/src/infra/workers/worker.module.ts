import { BullModule } from '@nestjs/bullmq';
import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import type { SESv2Client } from '@aws-sdk/client-sesv2';
import { QUEUES } from '@saas/shared';
import { EMAIL_SENDER } from '../../core/application/ports/email-sender';
import {
  METRICS_COLLECTOR,
} from '../../core/application/ports/metrics-collector.port';
import {
  awsConfig,
  databaseConfig,
  emailConfig,
  redisConfig,
  workersConfig,
} from '../../config/configuration';
import { validateConfig } from '../../config/env.validation';
import { AwsModule } from '../aws/aws.module';
import { AWS_SES_CLIENT } from '../aws/aws.tokens';
import { createEmailSender } from '../email/email-sender.factory';
import { CorrelationModule } from '../correlation/correlation.module';
import { PromClientMetricsCollector } from '../metrics/prom-client-metrics.collector';
import { PersistenceModule } from '../persistence/persistence.module';
import { AuditProcessor } from '../queue/audit.processor';
import { buildBullRootOptions } from '../queue/bullmq-root-options';
import { EmailProcessor } from '../queue/email.processor';
import { WorkerLifecycleLogger } from './worker-lifecycle.logger';

/**
 * Minimal NestJS module for the dedicated worker process (start:worker).
 *
 * It boots ONLY the audit + email consuming workers and their direct
 * dependencies. It does NOT include:
 *   - event/n8n/outbox queues or processors
 *   - HTTP controllers or Swagger
 *   - Auth, tenants, users, projects, analytics, billing modules
 *
 * In production set WORKERS_ENABLED=false in the HTTP API so it stops
 * consuming these two queues, and start this process independently.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validate: validateConfig,
      load: [awsConfig, databaseConfig, redisConfig, emailConfig, workersConfig],
    }),
    BullModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => buildBullRootOptions(config),
    }),
    BullModule.registerQueue({ name: QUEUES.AUDIT }),
    BullModule.registerQueue({ name: QUEUES.EMAIL }),
    PersistenceModule,
    CorrelationModule,
    AwsModule,
  ],
  providers: [
    AuditProcessor,
    EmailProcessor,
    WorkerLifecycleLogger,
    {
      provide: METRICS_COLLECTOR,
      useClass: PromClientMetricsCollector,
    },
    {
      provide: EMAIL_SENDER,
      useFactory: (config: ConfigService, sesClient: SESv2Client) =>
        createEmailSender(config, { sesClient }),
      inject: [ConfigService, AWS_SES_CLIENT],
    },
  ],
})
export class WorkerModule {}
