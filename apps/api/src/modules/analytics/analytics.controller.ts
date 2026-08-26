import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOperation,
  ApiResponse,
  ApiTags,
} from '@nestjs/swagger';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/guards/roles.decorator';
import { TenantGuard } from '../../common/tenancy/tenant.guard';
import { GetPlatformOverviewUseCase } from '../../core/application/use-cases/get-platform-overview.use-case';
import { GetTenantActivityUseCase } from '../../core/application/use-cases/get-tenant-activity.use-case';
import { GetTenantMetricsUseCase } from '../../core/application/use-cases/get-tenant-metrics.use-case';
import { GetTenantTrendsUseCase } from '../../core/application/use-cases/get-tenant-trends.use-case';
import { CurrentUser } from '../../infra/auth/current-user.decorator';
import type { AuthenticatedUser } from '../../infra/auth/current-user.decorator';
import { JwtAuthGuard } from '../../infra/auth/jwt-auth.guard';
import { TenantActivityQueryDto, TenantTrendsQueryDto } from './dto/analytics-query.dto';
import {
  TenantMetricsResponseDto,
  PlatformOverviewResponseDto,
  TenantActivityResponseDto,
  TenantTrendsResponseDto,
} from './dto/analytics-response.dto';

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
  @ApiOperation({ summary: 'Get aggregated metrics for the current tenant' })
  @ApiResponse({ status: 200, description: 'Tenant metrics returned', type: TenantMetricsResponseDto })
  getTenantMetrics(@CurrentUser() user: AuthenticatedUser) {
    return this.getTenantMetricsUseCase.execute({ tenantId: user.tenantId });
  }

  @Get('overview')
  @UseGuards(RolesGuard)
  @Roles('owner', 'admin')
  @ApiOperation({ summary: 'Get platform-wide overview (admin/owner only)' })
  @ApiResponse({ status: 200, description: 'Platform overview returned', type: PlatformOverviewResponseDto })
  @ApiResponse({ status: 403, description: 'Admin or owner role required for platform overview' })
  getOverview() {
    return this.getPlatformOverviewUseCase.execute();
  }

  @Get('activity')
  @ApiOperation({ summary: 'Get recent activity for the current tenant' })
  @ApiResponse({ status: 200, description: 'Tenant activity returned', type: TenantActivityResponseDto })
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
  @ApiOperation({ summary: 'Get creation and revenue trends for the current tenant' })
  @ApiResponse({ status: 200, description: 'Tenant trends returned', type: TenantTrendsResponseDto })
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
