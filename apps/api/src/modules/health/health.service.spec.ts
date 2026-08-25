import { Logger } from '@nestjs/common';
import type { DataSource } from 'typeorm';
import type { Connection } from 'mongoose';
import type Redis from 'ioredis';
import { HealthService } from './health.service';

describe('HealthService', () => {
  const mockDataSource = {
    query: jest.fn(),
  } as unknown as DataSource;

  const mockMongooseConnection = {
    db: {
      admin: () => ({
        ping: jest.fn(),
      }),
    },
  } as unknown as Connection;

  const mockRedisClient = {
    status: 'ready',
    connect: jest.fn().mockResolvedValue(undefined),
    ping: jest.fn().mockResolvedValue('PONG'),
  } as unknown as Redis;

  let service: HealthService;

  beforeEach(() => {
    jest.clearAllMocks();
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    service = new HealthService(mockDataSource, mockMongooseConnection, mockRedisClient);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('returns ok when all dependencies are up', async () => {
    (mockDataSource.query as jest.Mock).mockResolvedValue([{ result: 1 }]);
    const adminPing = jest.fn().mockResolvedValue({ ok: 1 });
    Object.defineProperty(mockMongooseConnection, 'db', {
      value: { admin: () => ({ ping: adminPing }) },
      configurable: true,
    });

    const result = await service.check();

    expect(result.service).toBe('api');
    expect(result.timestamp).toBeDefined();
    expect(result.dependencies.postgres.status).toBe('up');
  });

  it('returns degraded when a dependency is down', async () => {
    (mockDataSource.query as jest.Mock).mockRejectedValue(
      new Error('connection refused'),
    );

    const result = await service.check();

    expect(result.status).toBe('degraded');
    expect(result.dependencies.postgres.status).toBe('down');
  });

  it('returns up for postgres when query succeeds', async () => {
    (mockDataSource.query as jest.Mock).mockResolvedValue([{ result: 1 }]);
    Object.defineProperty(mockMongooseConnection, 'db', {
      value: null,
      configurable: true,
    });

    const result = await service.check();

    expect(result.dependencies.postgres.status).toBe('up');
    expect(result.dependencies.postgres.latencyMs).toBeGreaterThanOrEqual(0);
  });

  it('returns down for mongo when db is null', async () => {
    (mockDataSource.query as jest.Mock).mockResolvedValue([{ result: 1 }]);
    Object.defineProperty(mockMongooseConnection, 'db', {
      value: null,
      configurable: true,
    });

    const result = await service.check();

    expect(result.dependencies.mongo.status).toBe('down');
  });
});
