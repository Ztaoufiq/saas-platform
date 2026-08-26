import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { InjectDataSource } from '@nestjs/typeorm';
import type { Model } from 'mongoose';
import { DataSource } from 'typeorm';
import type {
  AnalyticsService,
  PlatformOverview,
  TenantActivity,
  TenantMetrics,
  TenantTrends,
  TrendPoint,
} from '../../core/application/ports/analytics.service';
import type { AuditLogDocument } from '../persistence/mongoose/schemas/audit-log.schema';
import { AuditLog } from '../persistence/mongoose/schemas/audit-log.schema';

@Injectable()
export class TypeOrmAnalyticsService implements AnalyticsService {
  private static readonly ALLOWED_TABLES = new Set(['tenants', 'users', 'projects']);

  constructor(
    @InjectDataSource() private readonly dataSource: DataSource,
    @InjectModel(AuditLog.name)
    private readonly auditModel: Model<AuditLogDocument>,
  ) {}

  async getTenantMetrics(tenantId: string): Promise<TenantMetrics> {
    const tenantRow = await this.dataSource.query(
      `SELECT "id", "name" FROM tenants WHERE "id" = $1`,
      [tenantId],
    );
    const tenantName = tenantRow[0]?.name ?? 'Unknown';

    const userCount = await this.countByTenant('users', tenantId);
    const projectCount = await this.countByTenant('projects', tenantId);

    const invoiceResult = await this.dataSource.query(
      `SELECT COUNT(*)::int AS "count", COALESCE(SUM("amount_cents"), 0)::int AS "total"
       FROM invoices WHERE "tenantId" = $1`,
      [tenantId],
    );
    const invoiceCount = invoiceResult[0]?.count ?? 0;
    const totalRevenueCents = invoiceResult[0]?.total ?? 0;

    const subResult = await this.dataSource.query(
      `SELECT COUNT(*)::int AS "count"
       FROM subscriptions
       WHERE "tenantId" = $1 AND "status" = 'active'`,
      [tenantId],
    );
    const activeSubscription = (subResult[0]?.count ?? 0) > 0;

    return {
      tenantId,
      tenantName,
      userCount,
      projectCount,
      invoiceCount,
      totalRevenueCents,
      activeSubscription,
    };
  }

  async getPlatformOverview(): Promise<PlatformOverview> {
    const tenantCount = await this.count('tenants');
    const userCount = await this.count('users');
    const projectCount = await this.count('projects');

    const invoiceResult = await this.dataSource.query(
      `SELECT COUNT(*)::int AS "count", COALESCE(SUM("amount_cents"), 0)::int AS "total"
       FROM invoices`,
    );
    const totalInvoices = invoiceResult[0]?.count ?? 0;
    const totalRevenueCents = invoiceResult[0]?.total ?? 0;

    const subResult = await this.dataSource.query(
      `SELECT COUNT(*)::int AS "count"
       FROM subscriptions WHERE "status" = 'active'`,
    );
    const activeSubscriptions = subResult[0]?.count ?? 0;

    return {
      totalTenants: tenantCount,
      totalUsers: userCount,
      totalProjects: projectCount,
      totalInvoices,
      totalRevenueCents,
      activeSubscriptions,
    };
  }

  async getTenantActivity(
    tenantId: string,
    limit = 10,
  ): Promise<TenantActivity> {
    const [recentProjects, recentUsers, auditBreakdown, totalAuditLogs] =
      await Promise.all([
        this.dataSource.query(
          `SELECT "id", "name", "slug", "created_at" AS "createdAt"
           FROM "projects"
           WHERE "tenantId" = $1
           ORDER BY "created_at" DESC
           LIMIT $2`,
          [tenantId, limit],
        ),
        this.dataSource.query(
          `SELECT "id", "email", "display_name" AS "displayName", "role", "created_at" AS "createdAt"
           FROM "users"
           WHERE "tenantId" = $1
           ORDER BY "created_at" DESC
           LIMIT $2`,
          [tenantId, limit],
        ),
        this.auditModel
          .aggregate([
            { $match: { tenantId } },
            {
              $group: {
                _id: { action: '$action', resource: '$resource' },
                count: { $sum: 1 },
              },
            },
            { $sort: { count: -1 } },
          ])
          .exec(),
        this.auditModel.countDocuments({ tenantId }).exec(),
      ]);

    return {
      recentProjects,
      recentUsers,
      auditBreakdown: auditBreakdown.map(
        (entry: { _id: { action: string; resource: string }; count: number }) => ({
          action: entry._id.action,
          resource: entry._id.resource,
          count: entry.count,
        }),
      ),
      totalAuditLogs,
    };
  }

  async getTenantTrends(
    tenantId: string,
    days = 30,
  ): Promise<TenantTrends> {
    const startDate = new Date(Date.now() - days * 86_400_000);

    const [projectRows, userRows, invoiceRows, revenueRows] =
      await Promise.all([
        this.dataSource.query(
          `SELECT DATE("created_at") AS "date", COUNT(*)::int AS "count"
           FROM "projects"
           WHERE "tenantId" = $1 AND "created_at" >= $2
           GROUP BY DATE("created_at")
           ORDER BY "date"`,
          [tenantId, startDate],
        ),
        this.dataSource.query(
          `SELECT DATE("created_at") AS "date", COUNT(*)::int AS "count"
           FROM "users"
           WHERE "tenantId" = $1 AND "created_at" >= $2
           GROUP BY DATE("created_at")
           ORDER BY "date"`,
          [tenantId, startDate],
        ),
        this.dataSource.query(
          `SELECT DATE("created_at") AS "date", COUNT(*)::int AS "count"
           FROM "invoices"
           WHERE "tenantId" = $1 AND "created_at" >= $2
           GROUP BY DATE("created_at")
           ORDER BY "date"`,
          [tenantId, startDate],
        ),
        this.dataSource.query(
          `SELECT DATE("created_at") AS "date", SUM("amount_cents")::int AS "count"
           FROM "invoices"
           WHERE "tenantId" = $1 AND "created_at" >= $2 AND "status" = 'paid'
           GROUP BY DATE("created_at")
           ORDER BY "date"`,
          [tenantId, startDate],
        ),
      ]);

    return {
      projects: this.fillGaps(projectRows, days),
      users: this.fillGaps(userRows, days),
      invoices: this.fillGaps(invoiceRows, days),
      revenue: this.fillGaps(revenueRows, days),
    };
  }

  private async countByTenant(table: string, tenantId: string): Promise<number> {
    if (!TypeOrmAnalyticsService.ALLOWED_TABLES.has(table)) {
      throw new Error(`Invalid table name: ${table}`);
    }
    const result = await this.dataSource.query(
      `SELECT COUNT(*)::int AS "count" FROM "${table}" WHERE "tenantId" = $1`,
      [tenantId],
    );
    return result[0]?.count ?? 0;
  }

  private async count(table: string): Promise<number> {
    if (!TypeOrmAnalyticsService.ALLOWED_TABLES.has(table)) {
      throw new Error(`Invalid table name: ${table}`);
    }
    const result = await this.dataSource.query(
      `SELECT COUNT(*)::int AS "count" FROM "${table}"`,
    );
    return result[0]?.count ?? 0;
  }

  private fillGaps(
    rows: Array<{ date: string; count: number }>,
    days: number,
  ): TrendPoint[] {
    const countsByDate = new Map<string, number>();
    for (const row of rows) {
      countsByDate.set(String(row.date), row.count);
    }

    const points: TrendPoint[] = [];
    const now = new Date();
    for (let i = days - 1; i >= 0; i--) {
      const d = new Date(now.getTime() - i * 86_400_000);
      const key = d.toISOString().slice(0, 10);
      points.push({ date: key, count: countsByDate.get(key) ?? 0 });
    }
    return points;
  }
}
