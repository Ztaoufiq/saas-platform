export const APP_NAME = 'SaaS Plateforme';
export const API_PREFIX = '/api';
export const API_VERSION = 'v1';

/** Maximum size of a single object stored in object storage (25 MiB). */
export const MAX_OBJECT_SIZE_BYTES = 25 * 1024 * 1024;

export const SCHEMAS = {
  PUBLIC: 'public',
} as const;

export const REDIS_KEYS = {
  tenantCache: (tenantId: string) => `tenant:${tenantId}`,
  rateLimit: (userId: string) => `ratelimit:${userId}`,
} as const;

export const QUEUES = {
  EMAIL: 'email',
  AUDIT: 'audit',
  EVENTS: 'events',
  BILLING: 'billing',
  N8N: 'n8n',
  SEARCH: 'search',
  OUTBOX: 'outbox',
  /** Periodic index reconciliation scheduler (SRCH-8): `search.reconcile`. */
  SEARCH_RECONCILE: 'search.reconcile',
} as const;
