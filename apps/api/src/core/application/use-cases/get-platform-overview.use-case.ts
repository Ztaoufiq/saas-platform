import type {
  AnalyticsService,
  PlatformOverview,
} from '../ports/analytics.service';

export class GetPlatformOverviewUseCase {
  constructor(private readonly analyticsService: AnalyticsService) {}

  async execute(): Promise<PlatformOverview> {
    return this.analyticsService.getPlatformOverview();
  }
}
