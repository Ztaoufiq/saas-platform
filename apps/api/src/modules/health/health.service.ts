import { Inject, Injectable, Logger } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { DataSource } from 'typeorm';
import { Connection } from 'mongoose';
import Redis from 'ioredis';

export interface DependencyStatus {
  status: 'up' | 'down';
  latencyMs: number;
}

export interface HealthResponse {
  status: 'ok' | 'degraded';
  service: string;
  timestamp: string;
  dependencies: {
    postgres: DependencyStatus;
    mongo: DependencyStatus;
    redis: DependencyStatus;
  };
}

const REDIS_CLIENT = 'REDIS_CLIENT';

@Injectable()
export class HealthService {
  private readonly logger = new Logger(HealthService.name);

  constructor(
    private readonly dataSource: DataSource,
    @InjectConnection() private readonly mongooseConnection: Connection,
    @Inject(REDIS_CLIENT) private readonly redisClient: Redis,
  ) {}

  async check(): Promise<HealthResponse> {
    const [postgres, mongo, redis] = await Promise.all([
      this.pingPostgres(),
      this.pingMongo(),
      this.pingRedis(),
    ]);

    const allUp =
      postgres.status === 'up' &&
      mongo.status === 'up' &&
      redis.status === 'up';

    return {
      status: allUp ? 'ok' : 'degraded',
      service: 'api',
      timestamp: new Date().toISOString(),
      dependencies: { postgres, mongo, redis },
    };
  }

  private async pingPostgres(): Promise<DependencyStatus> {
    const start = Date.now();
    try {
      await this.dataSource.query('SELECT 1');
      return { status: 'up', latencyMs: Date.now() - start };
    } catch (error) {
      this.logger.warn({ message: 'PostgreSQL health check failed', error: (error as Error).message });
      return { status: 'down', latencyMs: Date.now() - start };
    }
  }

  private async pingMongo(): Promise<DependencyStatus> {
    const start = Date.now();
    try {
      const db = this.mongooseConnection.db;
      if (!db) {
        return { status: 'down', latencyMs: Date.now() - start };
      }
      await db.admin().ping();
      return { status: 'up', latencyMs: Date.now() - start };
    } catch (error) {
      this.logger.warn({ message: 'MongoDB health check failed', error: (error as Error).message });
      return { status: 'down', latencyMs: Date.now() - start };
    }
  }

  private async pingRedis(): Promise<DependencyStatus> {
    const start = Date.now();
    try {
      if (this.redisClient.status !== 'ready') {
        await this.redisClient.connect();
      }
      await this.redisClient.ping();
      return { status: 'up', latencyMs: Date.now() - start };
    } catch (error) {
      this.logger.warn({ message: 'Redis health check failed', error: (error as Error).message });
      return { status: 'down', latencyMs: Date.now() - start };
    }
  }
}
