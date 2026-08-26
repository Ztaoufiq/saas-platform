import type {
  AnalyticsService,
  TenantActivity,
} from '../ports/analytics.service';

export class GetTenantActivityUseCase {
  constructor(private readonly analyticsService: AnalyticsService) {}

  async execute(input: {
    tenantId: string;
    limit?: number;
  }): Promise<TenantActivity> {
    return this.analyticsService.getTenantActivity(
      input.tenantId,
      input.limit,
    );
  }
}
