import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { TenantGuard } from '../../common/tenancy/tenant.guard';
import { GetPlatformOverviewUseCase } from '../../core/application/use-cases/get-platform-overview.use-case';
import { GetTenantActivityUseCase } from '../../core/application/use-cases/get-tenant-activity.use-case';
import { GetTenantMetricsUseCase } from '../../core/application/use-cases/get-tenant-metrics.use-case';
import { GetTenantTrendsUseCase } from '../../core/application/use-cases/get-tenant-trends.use-case';
import { CurrentUser } from '../../infra/auth/current-user.decorator';
import type { AuthenticatedUser } from '../../infra/auth/current-user.decorator';
import { JwtAuthGuard } from '../../infra/auth/jwt-auth.guard';
import { TenantActivityQueryDto, TenantTrendsQueryDto } from './dto/analytics-query.dto';

@ApiTags('analytics')
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, TenantGuard)
@Controller('analytics')
export class AnalyticsController {
  constructor(
    private readonly getTenantMetricsUseCase: GetTenantMetricsUseCase,
    private readonly getPlatformOverviewUseCase: GetPlatformOverviewUseCase,
    private readonly getTenantActivityUseCase: GetTenantActivityUseCase,
    private readonly getTenantTrendsUseCase: GetTenantTrendsUseCase,
  ) {}

  @Get('tenant')
  getTenantMetrics(@CurrentUser() user: AuthenticatedUser) {
    return this.getTenantMetricsUseCase.execute({ tenantId: user.tenantId });
  }

  @Get('overview')
  getOverview() {
    return this.getPlatformOverviewUseCase.execute();
  }

  @Get('activity')
  async getActivity(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: TenantActivityQueryDto,
  ) {
    return this.getTenantActivityUseCase.execute({
      tenantId: user.tenantId,
      limit: query.limit,
    });
  }

  @Get('trends')
  async getTrends(
    @CurrentUser() user: AuthenticatedUser,
    @Query() query: TenantTrendsQueryDto,
  ) {
    return this.getTenantTrendsUseCase.execute({
      tenantId: user.tenantId,
      days: query.days,
    });
  }
}
