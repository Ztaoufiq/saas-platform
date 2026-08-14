import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import type {
  AuditLogEntry,
  AuditLogRecord,
  AuditLogRepository as AuditLogRepositoryPort,
} from '../../../core/application/ports/audit-log.repository';
import { AuditLog, AuditLogDocument } from './schemas/audit-log.schema';

@Injectable()
export class AuditLogRepository implements AuditLogRepositoryPort {
  constructor(
    @InjectModel(AuditLog.name)
    private readonly model: Model<AuditLogDocument>,
  ) {}

  async record(entry: AuditLogEntry): Promise<AuditLogRecord> {
    const doc = await this.model.create(entry);
    return { id: doc._id.toString(), createdAt: doc.createdAt ?? new Date() };
  }

  async findByTenant(tenantId: string, limit = 50): Promise<AuditLogDocument[]> {
    return this.model
      .find({ tenantId })
      .sort({ createdAt: -1 })
      .limit(limit)
      .exec();
  }
}
