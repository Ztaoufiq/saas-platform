import type {
  AnalyticsService,
  TenantTrends,
} from '../ports/analytics.service';
import { GetTenantTrendsUseCase } from './get-tenant-trends.use-case';

describe('GetTenantTrendsUseCase', () => {
  const analyticsService: AnalyticsService = {
    getTenantMetrics: jest.fn(),
    getPlatformOverview: jest.fn(),
    getTenantActivity: jest.fn(),
    getTenantTrends: jest.fn(),
  };

  const useCase = new GetTenantTrendsUseCase(analyticsService);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns tenant trends for the given tenant', async () => {
    const trends: TenantTrends = {
      projects: [{ date: '2025-01-01', count: 3 }],
      users: [{ date: '2025-01-01', count: 2 }],
      invoices: [{ date: '2025-01-01', count: 1 }],
      revenue: [{ date: '2025-01-01', count: 5000 }],
    };
    (analyticsService.getTenantTrends as jest.Mock).mockResolvedValue(trends);

    const result = await useCase.execute({ tenantId: 't1' });

    expect(result).toBe(trends);
    expect(analyticsService.getTenantTrends).toHaveBeenCalledWith('t1', undefined);
  });

  it('passes days to the analytics service', async () => {
    const trends: TenantTrends = {
      projects: [],
      users: [],
      invoices: [],
      revenue: [],
    };
    (analyticsService.getTenantTrends as jest.Mock).mockResolvedValue(trends);

    const result = await useCase.execute({ tenantId: 't1', days: 7 });

    expect(result).toBe(trends);
    expect(analyticsService.getTenantTrends).toHaveBeenCalledWith('t1', 7);
  });
});
