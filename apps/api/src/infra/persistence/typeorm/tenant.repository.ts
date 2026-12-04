import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import {
  FindTenantParams,
  TenantRepository,
} from '../../../core/application/ports/tenant.repository';
import { Tenant } from '../../../core/domain/tenant.entity';
import { UNIQUE_VIOLATION_CODE } from '../../../core/domain/tenant-resolver';
import {
  ConflictError,
  NotFoundError,
} from '../../../core/errors/domain-error';
import { TenantEntity } from './tenant.entity';
import { TransactionContextStorage } from './transaction-context';

@Injectable()
export class TypeOrmTenantRepository implements TenantRepository {
  constructor(
    @InjectRepository(TenantEntity)
    private readonly repo: Repository<TenantEntity>,
    @Inject(TransactionContextStorage)
    private readonly context: TransactionContextStorage,
  ) {}

  private manager(): Repository<TenantEntity> {
    const active = this.context.getActiveManager();
    return active ? active.getRepository(TenantEntity) : this.repo;
  }

  async findById(params: FindTenantParams): Promise<Tenant | null> {
    const row = await this.manager().findOne({ where: { id: params.tenantId } });
    return row ? this.toDomain(row) : null;
  }

  async findBySlug(slug: string): Promise<Tenant | null> {
    const row = await this.manager().findOne({ where: { slug } });
    return row ? this.toDomain(row) : null;
  }

  async findByEmailDomain(emailDomain: string): Promise<Tenant | null> {
    const row = await this.manager().findOne({ where: { emailDomain } });
    return row ? this.toDomain(row) : null;
  }

  async save(tenant: Tenant): Promise<Tenant> {
    const manager = this.manager();

    try {
      await manager.insert({
        id: tenant.id,
        name: tenant.name,
        slug: tenant.slug,
        emailDomain: tenant.emailDomain,
        createdAt: tenant.createdAt,
      });
    } catch (error) {
      throw this.mapWriteError(error, tenant);
    }

    const saved = await manager.findOne({ where: { id: tenant.id } });
    if (!saved) {
      throw new NotFoundError('Tenant', tenant.id);
    }
    return this.toDomain(saved);
  }

  /**
   * A unique violation is wrapped as a fail-closed ConflictError while the
   * driver error is preserved as `cause`, so ResolveTenantUseCase can still
   * detect the concurrent-insert race through `isUniqueViolation`.
   */
  private mapWriteError(error: unknown, tenant: Tenant): Error {
    if (
      error instanceof QueryFailedError &&
      (error.driverError as { code?: string } | undefined)?.code ===
        UNIQUE_VIOLATION_CODE
    ) {
      const detail = tenant.emailDomain
        ? `slug "${tenant.slug}" ou domaine "${tenant.emailDomain}" déjà utilisé`
        : `slug "${tenant.slug}" déjà utilisé`;
      return new ConflictError('Tenant', detail, { cause: error });
    }
    return error instanceof Error ? error : new Error(String(error));
  }

  private toDomain(row: TenantEntity): Tenant {
    return Tenant.create({
      id: row.id,
      name: row.name,
      slug: row.slug,
      emailDomain: row.emailDomain,
      createdAt: row.createdAt,
    });
  }
}
