export interface TenantMetrics {
  tenantId: string;
  tenantName: string;
  userCount: number;
  projectCount: number;
  invoiceCount: number;
  totalRevenueCents: number;
  activeSubscription: boolean;
}

export interface PlatformOverview {
  totalTenants: number;
  totalUsers: number;
  totalProjects: number;
  totalInvoices: number;
  totalRevenueCents: number;
  activeSubscriptions: number;
}

export interface AuditActivity {
  action: string;
  resource: string;
  count: number;
}

export interface TenantActivity {
  recentProjects: Array<{
    id: string;
    name: string;
    slug: string;
    createdAt: Date;
  }>;
  recentUsers: Array<{
    id: string;
    email: string;
    displayName: string;
    role: string;
    createdAt: Date;
  }>;
  auditBreakdown: AuditActivity[];
  totalAuditLogs: number;
}

export interface TrendPoint {
  date: string;
  count: number;
}

export interface TenantTrends {
  projects: TrendPoint[];
  users: TrendPoint[];
  invoices: TrendPoint[];
  revenue: TrendPoint[];
}

export interface AnalyticsService {
  getTenantMetrics(tenantId: string): Promise<TenantMetrics>;
  getPlatformOverview(): Promise<PlatformOverview>;
  getTenantActivity(tenantId: string, limit?: number): Promise<TenantActivity>;
  getTenantTrends(tenantId: string, days?: number): Promise<TenantTrends>;
}

export const ANALYTICS_SERVICE = Symbol('ANALYTICS_SERVICE');
