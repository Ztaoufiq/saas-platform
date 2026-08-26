import { ApiProperty } from '@nestjs/swagger';

export class TrendPointResponseDto {
  @ApiProperty({ description: 'Date of the trend point (YYYY-MM-DD)', example: '2026-01-15' })
  date: string;

  @ApiProperty({ description: 'Count or revenue amount for the period', example: 12 })
  count: number;
}

export class TenantMetricsResponseDto {
  @ApiProperty({ description: 'UUID of the tenant', example: '550e8400-e29b-41d4-a716-446655440000' })
  tenantId: string;

  @ApiProperty({ description: 'Display name of the tenant', example: 'Acme Corp' })
  tenantName: string;

  @ApiProperty({ description: 'Number of users in the tenant', example: 15 })
  userCount: number;

  @ApiProperty({ description: 'Number of projects in the tenant', example: 8 })
  projectCount: number;

  @ApiProperty({ description: 'Number of invoices for the tenant', example: 24 })
  invoiceCount: number;

  @ApiProperty({ description: 'Total revenue in cents', example: 1250000 })
  totalRevenueCents: number;

  @ApiProperty({ description: 'Whether the tenant has an active subscription', example: true })
  activeSubscription: boolean;
}

export class PlatformOverviewResponseDto {
  @ApiProperty({ description: 'Total number of tenants on the platform', example: 42 })
  totalTenants: number;

  @ApiProperty({ description: 'Total number of users across all tenants', example: 310 })
  totalUsers: number;

  @ApiProperty({ description: 'Total number of projects across all tenants', example: 180 })
  totalProjects: number;

  @ApiProperty({ description: 'Total number of invoices across all tenants', example: 520 })
  totalInvoices: number;

  @ApiProperty({ description: 'Total revenue in cents across all tenants', example: 8950000 })
  totalRevenueCents: number;

  @ApiProperty({ description: 'Number of tenants with an active subscription', example: 38 })
  activeSubscriptions: number;
}

export class AuditActivityResponseDto {
  @ApiProperty({ description: 'Audit action type', example: 'CREATE_PROJECT' })
  action: string;

  @ApiProperty({ description: 'Resource type targeted by the action', example: 'project' })
  resource: string;

  @ApiProperty({ description: 'Number of occurrences', example: 12 })
  count: number;
}

export class TenantActivityResponseDto {
  @ApiProperty({
    description: 'Most recent projects in the tenant',
    type: [Object],
    example: [
      { id: '550e8400-e29b-41d4-a716-446655440000', name: 'Project Alpha', slug: 'project-alpha', createdAt: '2026-01-15T10:30:00.000Z' },
    ],
  })
  recentProjects: Array<{ id: string; name: string; slug: string; createdAt: Date }>;

  @ApiProperty({
    description: 'Most recent users in the tenant',
    type: [Object],
    example: [
      { id: '550e8400-e29b-41d4-a716-446655440000', email: 'user@acme.test', displayName: 'John Doe', role: 'admin', createdAt: '2026-01-15T10:30:00.000Z' },
    ],
  })
  recentUsers: Array<{ id: string; email: string; displayName: string; role: string; createdAt: Date }>;

  @ApiProperty({
    description: 'Audit log breakdown by action and resource',
    type: [AuditActivityResponseDto],
  })
  auditBreakdown: AuditActivityResponseDto[];

  @ApiProperty({ description: 'Total number of audit log entries', example: 256 })
  totalAuditLogs: number;
}

export class TenantTrendsResponseDto {
  @ApiProperty({
    description: 'Daily project creation trend',
    type: [TrendPointResponseDto],
  })
  projects: TrendPointResponseDto[];

  @ApiProperty({
    description: 'Daily user registration trend',
    type: [TrendPointResponseDto],
  })
  users: TrendPointResponseDto[];

  @ApiProperty({
    description: 'Daily invoice creation trend',
    type: [TrendPointResponseDto],
  })
  invoices: TrendPointResponseDto[];

  @ApiProperty({
    description: 'Daily revenue trend (in cents)',
    type: [TrendPointResponseDto],
  })
  revenue: TrendPointResponseDto[];
}
