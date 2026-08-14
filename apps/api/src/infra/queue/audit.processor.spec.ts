import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import type {
  AuditLogEntry,
  AuditLogRepository,
} from '../../core/application/ports/audit-log.repository';
import { AuditProcessor } from './audit.processor';

describe('AuditProcessor', () => {
  const auditLogs: AuditLogRepository = {
    record: jest.fn(),
  };

  const processor = new AuditProcessor(auditLogs);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('enregistre l’entrée d’audit dans le repository', async () => {
    const data: AuditLogEntry = {
      tenantId: 'tenant-1',
      actorId: 'user-1',
      action: 'CREATE',
      resource: 'tenant',
    };
    (auditLogs.record as jest.Mock).mockResolvedValue({
      id: 'log-1',
      createdAt: new Date(),
    });
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const job = { data } as Job<AuditLogEntry>;

    await processor.process(job);

    expect(auditLogs.record).toHaveBeenCalledWith(data);
    expect(loggerSpy).toHaveBeenCalled();
    loggerSpy.mockRestore();
  });

  it('propage l’erreur quand l’enregistrement échoue', async () => {
    const data: AuditLogEntry = {
      tenantId: 'tenant-1',
      actorId: 'user-1',
      action: 'CREATE',
      resource: 'tenant',
    };
    (auditLogs.record as jest.Mock).mockRejectedValue(
      new Error('database unavailable'),
    );
    const job = { data } as Job<AuditLogEntry>;

    await expect(processor.process(job)).rejects.toThrow('database unavailable');
  });
});
