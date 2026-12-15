import type { Model } from 'mongoose';
import { AuditLogRepository } from './audit-log.repository';
import type { AuditLogDocument } from './schemas/audit-log.schema';

describe('AuditLogRepository (mongo)', () => {
  const makeModel = (overrides: Record<string, unknown> = {}): Model<AuditLogDocument> =>
    ({
      create: jest.fn(),
      find: jest.fn(),
      ...overrides,
    }) as unknown as Model<AuditLogDocument>;

  it('records an audit entry and returns the created id/date (write shape)', async () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');
    const model = makeModel();
    (model.create as jest.Mock).mockResolvedValue({
      _id: { toString: () => 'mongo-id-1' },
      createdAt,
    });
    const repo = new AuditLogRepository(model);

    const result = await repo.record({
      tenantId: 'tenant-a',
      actorId: 'user-1',
      action: 'user.created',
      resource: 'user',
      payload: { userId: 'user-1' },
      correlationId: 'corr-1',
    });

    // Shape written to Mongo (DocumentDB 5.0 compatible plain document insert).
    expect(model.create).toHaveBeenCalledWith({
      tenantId: 'tenant-a',
      actorId: 'user-1',
      action: 'user.created',
      resource: 'user',
      payload: { userId: 'user-1' },
      correlationId: 'corr-1',
    });
    expect(result).toEqual({ id: 'mongo-id-1', createdAt });
  });

  it('finds tenant logs filtered by tenantId, sorted desc, limited (no cross-tenant leak)', async () => {
    const exec = jest.fn().mockResolvedValue([{ tenantId: 'tenant-a' }]);
    const limit = jest.fn().mockReturnValue({ exec });
    const sort = jest.fn().mockReturnValue({ limit });
    const model = makeModel();
    (model.find as jest.Mock).mockReturnValue({ sort });

    const repo = new AuditLogRepository(model);
    const rows = await repo.findByTenant('tenant-a', 25);

    // Tenant isolation is enforced in the query filter (critical).
    expect(model.find).toHaveBeenCalledWith({ tenantId: 'tenant-a' });
    expect(sort).toHaveBeenCalledWith({ createdAt: -1 });
    expect(limit).toHaveBeenCalledWith(25);
    expect(exec).toHaveBeenCalledTimes(1);
    expect(rows).toEqual([{ tenantId: 'tenant-a' }]);
  });

  it('defaults the limit to 50', async () => {
    const exec = jest.fn().mockResolvedValue([]);
    const limit = jest.fn().mockReturnValue({ exec });
    const sort = jest.fn().mockReturnValue({ limit });
    const model = makeModel();
    (model.find as jest.Mock).mockReturnValue({ sort });

    const repo = new AuditLogRepository(model);
    await repo.findByTenant('tenant-a');

    expect(limit).toHaveBeenCalledWith(50);
  });
});
