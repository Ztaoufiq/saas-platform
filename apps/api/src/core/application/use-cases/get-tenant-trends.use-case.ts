import type {
  AnalyticsService,
  TenantTrends,
} from '../ports/analytics.service';

export class GetTenantTrendsUseCase {
  constructor(private readonly analyticsService: AnalyticsService) {}

  async execute(input: {
    tenantId: string;
    days?: number;
  }): Promise<TenantTrends> {
    return this.analyticsService.getTenantTrends(input.tenantId, input.days);
  }
}
