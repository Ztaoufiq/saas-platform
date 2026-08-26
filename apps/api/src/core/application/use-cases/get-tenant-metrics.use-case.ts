import type {
  AnalyticsService,
  TenantMetrics,
} from '../ports/analytics.service';

export class GetTenantMetricsUseCase {
  constructor(private readonly analyticsService: AnalyticsService) {}

  async execute(input: { tenantId: string }): Promise<TenantMetrics> {
    return this.analyticsService.getTenantMetrics(input.tenantId);
  }
}
