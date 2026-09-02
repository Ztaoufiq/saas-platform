export interface AuditLogEntry {
  tenantId: string;
  actorId: string;
  action: string;
  resource: string;
  payload?: Record<string, unknown>;
  correlationId?: string;
}

export interface AuditLogRecord {
  id: string;
  createdAt: Date;
}

export interface AuditLogRepository {
  record(entry: AuditLogEntry): Promise<AuditLogRecord>;
}

export const AUDIT_LOG_REPOSITORY = Symbol('AUDIT_LOG_REPOSITORY');
