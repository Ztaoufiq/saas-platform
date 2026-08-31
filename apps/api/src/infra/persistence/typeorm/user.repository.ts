import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import type {
  CursorPage,
  CursorParams,
} from '../../../core/application/ports/pagination';
import {
  CountUsersByTenantParams,
  CreateUserParams,
  DeleteUserParams,
  FindUserByEmailParams,
  FindUserParams,
  UpdateUserRoleParams,
  UserRepository,
} from '../../../core/application/ports/user.repository';
import { User, UserRole } from '../../../core/domain/user.entity';
import { decodeCursor, encodeCursor } from './cursor';
import { TransactionContextStorage } from './transaction-context';
import { UserEntity, UserRoleColumn } from './user.entity';

const ROLE_TO_COLUMN: Record<UserRole, UserRoleColumn> = {
  [UserRole.Owner]: UserRoleColumn.Owner,
  [UserRole.Admin]: UserRoleColumn.Admin,
  [UserRole.Member]: UserRoleColumn.Member,
};

const COLUMN_TO_ROLE: Record<UserRoleColumn, UserRole> = {
  [UserRoleColumn.Owner]: UserRole.Owner,
  [UserRoleColumn.Admin]: UserRole.Admin,
  [UserRoleColumn.Member]: UserRole.Member,
};

function toRoleColumn(role: UserRole): UserRoleColumn {
  const column = ROLE_TO_COLUMN[role];
  if (!column) {
    throw new Error(`Unsupported role: ${role}`);
  }
  return column;
}

function toDomainRole(role: UserRoleColumn): UserRole {
  const domainRole = COLUMN_TO_ROLE[role];
  if (!domainRole) {
    throw new Error(`Unsupported role column: ${role}`);
  }
  return domainRole;
}

@Injectable()
export class TypeOrmUserRepository implements UserRepository {
  constructor(
    @InjectRepository(UserEntity)
    private readonly repo: Repository<UserEntity>,
    @Inject(TransactionContextStorage)
    private readonly context: TransactionContextStorage,
  ) {}

  private manager(): Repository<UserEntity> {
    const active = this.context.getActiveManager();
    return active ? active.getRepository(UserEntity) : this.repo;
  }

  async findById(params: FindUserParams): Promise<User | null> {
    const row = await this.manager().findOne({
      where: { id: params.id, tenantId: params.tenantId },
    });
    return row ? this.toDomain(row) : null;
  }

  async findByEmail(params: FindUserByEmailParams): Promise<User | null> {
    const row = await this.manager().findOne({
      where: { email: params.email, tenantId: params.tenantId },
    });
    return row ? this.toDomain(row) : null;
  }

  async create(params: CreateUserParams): Promise<User> {
    const manager = this.manager();
    const row = await manager.save(
      manager.create({
        id: randomUUID(),
        tenantId: params.tenantId,
        email: params.email,
        displayName: params.displayName,
        role: toRoleColumn(params.role),
      }),
    );
    return this.toDomain(row);
  }

  async countByTenant(params: CountUsersByTenantParams): Promise<number> {
    return this.manager().count({ where: { tenantId: params.tenantId } });
  }

  async list(params: CursorParams): Promise<CursorPage<User>> {
    const manager = this.manager();
    const qb = manager
      .createQueryBuilder('user')
      .where('user.tenantId = :tenantId', { tenantId: params.tenantId })
      .orderBy('user.createdAt', 'ASC')
      .addOrderBy('user.id', 'ASC')
      .take(params.limit + 1);

    if (params.cursor) {
      const cursor = decodeCursor(params.cursor);
      qb.andWhere(
        '(user.createdAt > :cursorCreatedAt OR (user.createdAt = :cursorCreatedAt AND user.id > :cursorId))',
        {
          cursorCreatedAt: cursor.createdAt,
          cursorId: cursor.id,
        },
      );
    }

    const rows = await qb.getMany();
    const hasMore = rows.length > params.limit;
    const pageRows = hasMore ? rows.slice(0, params.limit) : rows;

    const last = pageRows[pageRows.length - 1];
    const nextCursor =
      hasMore && last ? encodeCursor({ createdAt: last.createdAt.toISOString(), id: last.id }) : null;

    return {
      items: pageRows.map((row) => this.toDomain(row)),
      nextCursor,
    };
  }

  async updateRole(params: UpdateUserRoleParams): Promise<User | null> {
    const manager = this.manager();
    const row = await manager.findOne({
      where: { id: params.id, tenantId: params.tenantId },
    });
    if (!row) {
      return null;
    }
    row.role = toRoleColumn(params.role);
    const saved = await manager.save(row);
    return this.toDomain(saved);
  }

  async delete(params: DeleteUserParams): Promise<void> {
    await this.manager().delete({ id: params.id, tenantId: params.tenantId });
  }

  private toDomain(row: UserEntity): User {
    return User.create({
      id: row.id,
      tenantId: row.tenantId,
      email: row.email,
      displayName: row.displayName,
      role: toDomainRole(row.role),
      createdAt: row.createdAt,
    });
  }
}
