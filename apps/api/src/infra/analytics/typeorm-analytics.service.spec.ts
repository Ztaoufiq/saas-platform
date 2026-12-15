import type { Model } from 'mongoose';
import type { DataSource } from 'typeorm';
import type { AuditLogDocument } from '../persistence/mongoose/schemas/audit-log.schema';
import { TypeOrmAnalyticsService } from './typeorm-analytics.service';

describe('TypeOrmAnalyticsService', () => {
  let service: TypeOrmAnalyticsService;
  let dataSource: DataSource;
  let auditModel: Model<AuditLogDocument>;

  beforeEach(() => {
    dataSource = {
      query: jest.fn(),
    } as unknown as DataSource;

    auditModel = {
      aggregate: jest.fn(),
      countDocuments: jest.fn(),
    } as unknown as Model<AuditLogDocument>;

    service = new TypeOrmAnalyticsService(dataSource, auditModel);
  });

  describe('getTenantMetrics', () => {
    it('returns formatted tenant metrics', async () => {
      (dataSource.query as jest.Mock)
        .mockResolvedValueOnce([{ id: 't1', name: 'Acme' }])
        .mockResolvedValueOnce([{ count: 5 }])
        .mockResolvedValueOnce([{ count: 3 }])
        .mockResolvedValueOnce([{ count: 2, total: 1500 }])
        .mockResolvedValueOnce([{ count: 1 }]);

      const result = await service.getTenantMetrics('t1');

      expect(result).toEqual({
        tenantId: 't1',
        tenantName: 'Acme',
        userCount: 5,
        projectCount: 3,
        invoiceCount: 2,
        totalRevenueCents: 1500,
        activeSubscription: true,
      });
    });

    it('uses default values when queries return empty', async () => {
      (dataSource.query as jest.Mock)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ count: 0 }])
        .mockResolvedValueOnce([{ count: 0 }])
        .mockResolvedValueOnce([{ count: 0, total: 0 }])
        .mockResolvedValueOnce([{ count: 0 }]);

      const result = await service.getTenantMetrics('t1');

      expect(result.tenantName).toBe('Unknown');
      expect(result.activeSubscription).toBe(false);
    });
  });

  describe('getPlatformOverview', () => {
    it('returns formatted platform overview', async () => {
      (dataSource.query as jest.Mock)
        .mockResolvedValueOnce([{ count: 10 }])
        .mockResolvedValueOnce([{ count: 50 }])
        .mockResolvedValueOnce([{ count: 100 }])
        .mockResolvedValueOnce([{ count: 200, total: 50000 }])
        .mockResolvedValueOnce([{ count: 15 }]);

      const result = await service.getPlatformOverview();

      expect(result).toEqual({
        totalTenants: 10,
        totalUsers: 50,
        totalProjects: 100,
        totalInvoices: 200,
        totalRevenueCents: 50000,
        activeSubscriptions: 15,
      });
    });
  });

  describe('getTenantActivity', () => {
    it('queries projects, users, audit breakdown and total audit logs', async () => {
      const projects = [{ id: 'p1', name: 'Proj', slug: 'proj', createdAt: new Date() }];
      const users = [{ id: 'u1', email: 'a@b.com', displayName: 'Alice', role: 'owner', createdAt: new Date() }];
      const auditBreakdown = [{ _id: { action: 'create', resource: 'project' }, count: 3 }];
      const totalAuditLogs = 10;

      (dataSource.query as jest.Mock)
        .mockResolvedValueOnce(projects)
        .mockResolvedValueOnce(users);

      const aggregateChain = {
        exec: jest.fn().mockResolvedValue(auditBreakdown),
      };
      (auditModel.aggregate as jest.Mock).mockReturnValue(aggregateChain);
      (auditModel.countDocuments as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue(totalAuditLogs),
      });

      const result = await service.getTenantActivity('t1');

      expect(result.recentProjects).toEqual(projects);
      expect(result.recentUsers).toEqual(users);
      expect(result.auditBreakdown).toEqual([
        { action: 'create', resource: 'project', count: 3 },
      ]);
      expect(result.totalAuditLogs).toBe(10);
      expect(auditModel.aggregate).toHaveBeenCalledWith([
        { $match: { tenantId: 't1' } },
        {
          $group: {
            _id: { action: '$action', resource: '$resource' },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
      ]);
    });

    it('passes limit to Postgres queries', async () => {
      (dataSource.query as jest.Mock)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      (auditModel.aggregate as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue([]),
      });
      (auditModel.countDocuments as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue(0),
      });

      await service.getTenantActivity('t1', 5);

      expect((dataSource.query as jest.Mock).mock.calls[0][1]).toEqual(['t1', 5]);
      expect((dataSource.query as jest.Mock).mock.calls[1][1]).toEqual(['t1', 5]);
    });

    it('uses default limit of 10', async () => {
      (dataSource.query as jest.Mock)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      (auditModel.aggregate as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue([]),
      });
      (auditModel.countDocuments as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue(0),
      });

      await service.getTenantActivity('t1');

      expect((dataSource.query as jest.Mock).mock.calls[0][1]).toEqual(['t1', 10]);
      expect((dataSource.query as jest.Mock).mock.calls[1][1]).toEqual(['t1', 10]);
    });

    it('filters audit by tenantId', async () => {
      (dataSource.query as jest.Mock)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      (auditModel.aggregate as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue([]),
      });
      (auditModel.countDocuments as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue(0),
      });

      await service.getTenantActivity('t1');

      expect(auditModel.countDocuments).toHaveBeenCalledWith({ tenantId: 't1' });
    });

    it('uses DocumentDB 5.0 / Mongo 4.0 compatible aggregation stages only (match/group/sort)', async () => {
      (dataSource.query as jest.Mock)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      const aggregateExec = jest.fn().mockResolvedValue([
        { _id: { action: 'project.created', resource: 'project' }, count: 2 },
      ]);
      (auditModel.aggregate as jest.Mock).mockReturnValue({ exec: aggregateExec });
      (auditModel.countDocuments as jest.Mock).mockReturnValue({
        exec: jest.fn().mockResolvedValue(2),
      });

      const result = await service.getTenantActivity('tenant-x');

      // The aggregation must stay within the DocumentDB-supported subset used here:
      // $match (equality) + $group ($sum) + $sort. No $lookup/$facet/$setWindowFields/etc.
      const pipeline = (auditModel.aggregate as jest.Mock).mock.calls[0][0];
      expect(pipeline).toEqual([
        { $match: { tenantId: 'tenant-x' } },
        {
          $group: {
            _id: { action: '$action', resource: '$resource' },
            count: { $sum: 1 },
          },
        },
        { $sort: { count: -1 } },
      ]);
      expect(Object.keys(pipeline[0].$match)).toEqual(['tenantId']);
      expect(auditModel.countDocuments).toHaveBeenCalledWith({ tenantId: 'tenant-x' });
      expect(result.auditBreakdown).toEqual([
        { action: 'project.created', resource: 'project', count: 2 },
      ]);
      expect(result.totalAuditLogs).toBe(2);
    });
  });

  describe('getTenantTrends', () => {
    beforeEach(() => {
      jest.useFakeTimers();
      jest.setSystemTime(new Date('2025-06-15T12:00:00Z'));
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('returns trend data with gap filling for missing dates', async () => {
      (dataSource.query as jest.Mock)
        .mockResolvedValueOnce([{ date: '2025-06-13', count: 3 }])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([{ date: '2025-06-14', count: 1 }])
        .mockResolvedValueOnce([{ date: '2025-06-13', count: 500 }]);

      const result = await service.getTenantTrends('t1', 3);

      expect(result.projects).toHaveLength(3);
      expect(result.users).toHaveLength(3);
      expect(result.invoices).toHaveLength(3);
      expect(result.revenue).toHaveLength(3);

      expect(result.projects[0]!.count).toBe(3);
      expect(result.projects[1]!.count).toBe(0);
      expect(result.projects[2]!.count).toBe(0);

      expect(result.users[0]!.count).toBe(0);
      expect(result.users[1]!.count).toBe(0);
      expect(result.users[2]!.count).toBe(0);

      expect(result.invoices[0]!.count).toBe(0);
      expect(result.invoices[1]!.count).toBe(1);
      expect(result.invoices[2]!.count).toBe(0);
    });

    it('uses default 30 days', async () => {
      (dataSource.query as jest.Mock)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      const result = await service.getTenantTrends('t1');

      expect(result.projects).toHaveLength(30);
      expect(result.users).toHaveLength(30);
      expect(result.invoices).toHaveLength(30);
      expect(result.revenue).toHaveLength(30);
    });

    it('passes tenantId to all queries', async () => {
      (dataSource.query as jest.Mock)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      await service.getTenantTrends('t1', 7);

      for (const call of (dataSource.query as jest.Mock).mock.calls) {
        expect(call[1][0]).toBe('t1');
      }
    });

    it('uses SUM for revenue query', async () => {
      (dataSource.query as jest.Mock)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      await service.getTenantTrends('t1', 3);

      const revenueQuery = (dataSource.query as jest.Mock).mock.calls[3][0];
      expect(revenueQuery).toContain('SUM("amount_cents")');
      expect(revenueQuery).toContain('"status" = \'paid\'');
    });

    it('returns dates in YYYY-MM-DD format', async () => {
      (dataSource.query as jest.Mock)
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([])
        .mockResolvedValueOnce([]);

      const result = await service.getTenantTrends('t1', 3);

      for (const point of result.projects) {
        expect(point.date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      }
    });
  });
});
