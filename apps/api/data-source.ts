import 'reflect-metadata';
import * as path from 'node:path';
import { config } from 'dotenv';
import { DataSource, DataSourceOptions } from 'typeorm';
import { buildPostgresConnectionOptions } from './src/config/postgres-options.js';
import { TenantEntity } from './src/infra/persistence/typeorm/tenant.entity.js';
import { UserEntity } from './src/infra/persistence/typeorm/user.entity.js';
import { ProjectAttachmentEntity } from './src/infra/persistence/typeorm/project-attachment.entity.js';
import { ProjectEntity } from './src/infra/persistence/typeorm/project.entity.js';
import { InvoiceEntity } from './src/infra/persistence/typeorm/invoice.entity.js';
import { SubscriptionEntity } from './src/infra/persistence/typeorm/subscription.entity.js';
import { WorkflowEntity } from './src/infra/persistence/typeorm/workflow.entity.js';
import { OutboxEntity } from './src/infra/persistence/typeorm/outbox.entity.js';

// Load .env for CLI context (outside NestJS ConfigModule)
// Compiled to dist-migrations/, so go up one level to reach apps/api/.env
config({ path: path.resolve(__dirname, '..', '.env') });

const connection = buildPostgresConnectionOptions(process.env);

const options: DataSourceOptions = {
  type: 'postgres',
  host: process.env.POSTGRES_HOST ?? 'localhost',
  port: Number(process.env.POSTGRES_PORT ?? 5432),
  username: process.env.POSTGRES_USER ?? 'saas',
  password: process.env.POSTGRES_PASSWORD ?? 'saas',
  database: process.env.POSTGRES_DB ?? 'saas',
  // RDS-compatible TLS/pool. Defaults keep local dev unchanged (SSL off).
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
  migrations: [path.join(__dirname, 'src/migrations/*.js')],
  synchronize: false,
  logging: ['error', 'warn', 'info'],
};

export default new DataSource(options);
