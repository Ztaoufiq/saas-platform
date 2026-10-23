import { Inject, Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import type {
  CursorPage,
  CursorParams,
} from '../../../core/application/ports/pagination';
import {
  CountOwnersByTenantParams,
  CountUsersByTenantParams,
  DeleteUserParams,
  FindUserByEmailParams,
  FindUserParams,
  UserRepository,
} from '../../../core/application/ports/user.repository';
import { User, UserRole } from '../../../core/domain/user.entity';
import { ConflictError, NotFoundError } from '../../../core/errors/domain-error';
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

  async save(user: User): Promise<User> {
    const manager = this.manager();

    if (user.version === 0) {
      await manager.insert({
        id: user.id,
        tenantId: user.tenantId,
        email: user.email,
        displayName: user.displayName,
        role: toRoleColumn(user.role),
        version: 1,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      });
    } else {
      const result = await manager.update(
        {
          id: user.id,
          tenantId: user.tenantId,
          version: user.version,
        },
        {
          role: toRoleColumn(user.role),
          updatedAt: user.updatedAt,
          version: user.version + 1,
        },
      );

      if (result.affected === 0) {
        throw new ConflictError('USER', 'modification concurrente détectée');
      }
    }

    const saved = await manager.findOne({
      where: { id: user.id, tenantId: user.tenantId },
    });
    if (!saved) {
      throw new NotFoundError('User', user.id);
    }
    return this.toDomain(saved);
  }

  async countByTenant(params: CountUsersByTenantParams): Promise<number> {
    return this.manager().count({ where: { tenantId: params.tenantId } });
  }

  async countOwnersByTenant(
    params: CountOwnersByTenantParams,
  ): Promise<number> {
    return this.manager().count({
      where: { tenantId: params.tenantId, role: UserRoleColumn.Owner },
    });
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
      hasMore && last
        ? encodeCursor({
            createdAt: last.createdAt.toISOString(),
            id: last.id,
          })
        : null;

    return {
      items: pageRows.map((row) => this.toDomain(row)),
      nextCursor,
    };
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
      updatedAt: row.updatedAt,
      version: row.version,
    });
  }
}
