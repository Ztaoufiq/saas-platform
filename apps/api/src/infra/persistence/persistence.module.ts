import { Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AUDIT_LOG_REPOSITORY } from '../../core/application/ports/audit-log.repository';
import { INVOICE_REPOSITORY } from '../../core/application/ports/invoice.repository';
import { OUTBOX_REPOSITORY } from '../../core/application/ports/outbox.repository';
import { PROJECT_ATTACHMENT_REPOSITORY } from '../../core/application/ports/project-attachment.repository';
import { PROJECT_REPOSITORY } from '../../core/application/ports/project.repository';
import { SUBSCRIPTION_REPOSITORY } from '../../core/application/ports/subscription.repository';
import { TENANT_REPOSITORY } from '../../core/application/ports/tenant.repository';
import { TRANSACTION_MANAGER } from '../../core/application/ports/transaction-manager';
import { USER_REPOSITORY } from '../../core/application/ports/user.repository';
import { WORKFLOW_REPOSITORY } from '../../core/application/ports/workflow.repository';
import { AuditLogRepository } from './mongoose/audit-log.repository';
import { AuditLog, AuditLogSchema } from './mongoose/schemas/audit-log.schema';
import { buildMongoConnectionOptions } from '../../config/mongo-options';
import { buildPostgresConnectionOptions } from '../../config/postgres-options';
import { InvoiceEntity } from './typeorm/invoice.entity';
import { TypeOrmInvoiceRepository } from './typeorm/invoice.repository';
import { OutboxEntity } from './typeorm/outbox.entity';
import { TypeOrmOutboxRepository } from './typeorm/outbox.repository';
import { ProjectAttachmentEntity } from './typeorm/project-attachment.entity';
import { TypeOrmProjectAttachmentRepository } from './typeorm/project-attachment.repository';
import { ProjectEntity } from './typeorm/project.entity';
import { TypeOrmProjectRepository } from './typeorm/project.repository';
import { SubscriptionEntity } from './typeorm/subscription.entity';
import { TypeOrmSubscriptionRepository } from './typeorm/subscription.repository';
import { TenantEntity } from './typeorm/tenant.entity';
import { TypeOrmTenantRepository } from './typeorm/tenant.repository';
import { TransactionContextStorage } from './typeorm/transaction-context';
import { TypeOrmTransactionManager } from './typeorm/transaction-manager';
import { UserEntity } from './typeorm/user.entity';
import { TypeOrmUserRepository } from './typeorm/user.repository';
import { WorkflowEntity } from './typeorm/workflow.entity';
import { TypeOrmWorkflowRepository } from './typeorm/workflow.repository';

@Global()
@Module({
  imports: [
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const connection = buildPostgresConnectionOptions(process.env);
        return {
          type: 'postgres',
          host: config.get<string>('database.postgres.host'),
          port: config.get<number>('database.postgres.port'),
          username: config.get<string>('database.postgres.username'),
          password: config.get<string>('database.postgres.password'),
          database: config.get<string>('database.postgres.database'),
          // RDS-compatible TLS/pool. SSL is disabled by default for local dev.
          ssl: connection.ssl,
          extra: connection.extra,
          entities: [
            TenantEntity,
            UserEntity,
            ProjectEntity,
            ProjectAttachmentEntity,
            InvoiceEntity,
            SubscriptionEntity,
            WorkflowEntity,
            OutboxEntity,
          ],
          autoLoadEntities: true,
          // Schema is managed exclusively by TypeORM migrations (run via
          // `npm run migration:run`). Auto-sync is always disabled to avoid
          // implicit schema changes in any environment.
          synchronize: false,
        };
      },
    }),
    TypeOrmModule.forFeature([
      TenantEntity,
      UserEntity,
      ProjectEntity,
      ProjectAttachmentEntity,
      InvoiceEntity,
      SubscriptionEntity,
      WorkflowEntity,
      OutboxEntity,
    ]),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        // buildMongoConnectionOptions reads TLS/retryWrites/topology from env.
        // The URI comes from validated config (same source of truth) with a
        // safe local default; the helper never logs the URI (may contain creds).
        const mongo = buildMongoConnectionOptions({
          ...process.env,
          MONGO_URI:
            config.get<string>('database.mongoUri') ?? process.env.MONGO_URI,
        });
        return {
          uri: mongo.uri,
          ...mongo.options,
        };
      },
    }),
    MongooseModule.forFeature([
      { name: AuditLog.name, schema: AuditLogSchema },
    ]),
  ],
  providers: [
    TransactionContextStorage,
    { provide: TRANSACTION_MANAGER, useClass: TypeOrmTransactionManager },
    { provide: TENANT_REPOSITORY, useClass: TypeOrmTenantRepository },
    { provide: USER_REPOSITORY, useClass: TypeOrmUserRepository },
    { provide: PROJECT_REPOSITORY, useClass: TypeOrmProjectRepository },
    {
      provide: PROJECT_ATTACHMENT_REPOSITORY,
      useClass: TypeOrmProjectAttachmentRepository,
    },
    { provide: INVOICE_REPOSITORY, useClass: TypeOrmInvoiceRepository },
    {
      provide: SUBSCRIPTION_REPOSITORY,
      useClass: TypeOrmSubscriptionRepository,
    },
    { provide: OUTBOX_REPOSITORY, useClass: TypeOrmOutboxRepository },
    { provide: AUDIT_LOG_REPOSITORY, useClass: AuditLogRepository },
    { provide: WORKFLOW_REPOSITORY, useClass: TypeOrmWorkflowRepository },
  ],
  exports: [
    TRANSACTION_MANAGER,
    TransactionContextStorage,
    TENANT_REPOSITORY,
    USER_REPOSITORY,
    PROJECT_REPOSITORY,
    PROJECT_ATTACHMENT_REPOSITORY,
    INVOICE_REPOSITORY,
    SUBSCRIPTION_REPOSITORY,
    OUTBOX_REPOSITORY,
    AUDIT_LOG_REPOSITORY,
    WORKFLOW_REPOSITORY,
  ],
})
export class PersistenceModule {}
