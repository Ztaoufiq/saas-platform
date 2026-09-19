import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import {
  CreateTenantParams,
  FindTenantParams,
  TenantRepository,
} from '../../../core/application/ports/tenant.repository';
import { Tenant } from '../../../core/domain/tenant.entity';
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

  async create(params: CreateTenantParams): Promise<Tenant> {
    const manager = this.manager();
    const row = await manager.save(
      manager.create({ id: randomUUID(), ...params }),
    );
    return this.toDomain(row);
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
