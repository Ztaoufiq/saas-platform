import type { AuditLogEntry } from './audit-log.repository';

export interface AuditGateway {
  emit(entry: AuditLogEntry): Promise<void>;
}

export const AUDIT_GATEWAY = Symbol('AUDIT_GATEWAY');
