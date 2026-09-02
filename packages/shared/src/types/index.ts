export type TenantId = string;
export type UserId = string;

export interface ApiResponse<T> {
  data: T;
  meta?: Record<string, unknown>;
}

export interface Paginated<T> {
  items: T[];
  page: number;
  pageSize: number;
  total: number;
}

export interface TenantScoped {
  tenantId: TenantId;
}

export * from './billing.js';
export * from './billing-events.js';
