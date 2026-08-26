import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ANALYTICS_SERVICE } from '../../core/application/ports/analytics.service';
import type { AnalyticsService } from '../../core/application/ports/analytics.service';
import { GetPlatformOverviewUseCase } from '../../core/application/use-cases/get-platform-overview.use-case';
import { GetTenantActivityUseCase } from '../../core/application/use-cases/get-tenant-activity.use-case';
import { GetTenantMetricsUseCase } from '../../core/application/use-cases/get-tenant-metrics.use-case';
import { GetTenantTrendsUseCase } from '../../core/application/use-cases/get-tenant-trends.use-case';
import { TypeOrmAnalyticsService } from '../../infra/analytics/typeorm-analytics.service';
import {
  AuditLog,
  AuditLogSchema,
} from '../../infra/persistence/mongoose/schemas/audit-log.schema';
import { AnalyticsController } from './analytics.controller';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: AuditLog.name, schema: AuditLogSchema }]),
  ],
  controllers: [AnalyticsController],
  providers: [
    {
      provide: ANALYTICS_SERVICE,
      useClass: TypeOrmAnalyticsService,
    },
    {
      provide: GetTenantMetricsUseCase,
      useFactory: (analytics: AnalyticsService) =>
        new GetTenantMetricsUseCase(analytics),
      inject: [ANALYTICS_SERVICE],
    },
    {
      provide: GetPlatformOverviewUseCase,
      useFactory: (analytics: AnalyticsService) =>
        new GetPlatformOverviewUseCase(analytics),
      inject: [ANALYTICS_SERVICE],
    },
    {
      provide: GetTenantActivityUseCase,
      useFactory: (analytics: AnalyticsService) =>
        new GetTenantActivityUseCase(analytics),
      inject: [ANALYTICS_SERVICE],
    },
    {
      provide: GetTenantTrendsUseCase,
      useFactory: (analytics: AnalyticsService) =>
        new GetTenantTrendsUseCase(analytics),
      inject: [ANALYTICS_SERVICE],
    },
  ],
})
export class AnalyticsModule {}
