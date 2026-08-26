import type {
  AnalyticsService,
  TenantActivity,
} from '../ports/analytics.service';
import { GetTenantActivityUseCase } from './get-tenant-activity.use-case';

describe('GetTenantActivityUseCase', () => {
  const analyticsService: AnalyticsService = {
    getTenantMetrics: jest.fn(),
    getPlatformOverview: jest.fn(),
    getTenantActivity: jest.fn(),
    getTenantTrends: jest.fn(),
  };

  const useCase = new GetTenantActivityUseCase(analyticsService);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('returns tenant activity for the given tenant', async () => {
    const activity: TenantActivity = {
      recentProjects: [
        { id: 'p1', name: 'Project A', slug: 'project-a', createdAt: new Date() },
      ],
      recentUsers: [
        { id: 'u1', email: 'a@test.com', displayName: 'Alice', role: 'owner', createdAt: new Date() },
      ],
      auditBreakdown: [{ action: 'create', resource: 'project', count: 5 }],
      totalAuditLogs: 10,
    };
    (analyticsService.getTenantActivity as jest.Mock).mockResolvedValue(activity);

    const result = await useCase.execute({ tenantId: 't1' });

    expect(result).toBe(activity);
    expect(analyticsService.getTenantActivity).toHaveBeenCalledWith('t1', undefined);
  });

  it('passes limit to the analytics service', async () => {
    const activity: TenantActivity = {
      recentProjects: [],
      recentUsers: [],
      auditBreakdown: [],
      totalAuditLogs: 0,
    };
    (analyticsService.getTenantActivity as jest.Mock).mockResolvedValue(activity);

    const result = await useCase.execute({ tenantId: 't1', limit: 5 });

    expect(result).toBe(activity);
    expect(analyticsService.getTenantActivity).toHaveBeenCalledWith('t1', 5);
  });
});
