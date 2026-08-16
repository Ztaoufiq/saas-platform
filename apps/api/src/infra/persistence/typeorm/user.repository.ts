import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import {
  CountUsersByTenantParams,
  CreateUserParams,
  DeleteUserParams,
  FindUserByEmailParams,
  FindUserParams,
  ListUsersParams,
  UpdateUserRoleParams,
  UserRepository,
} from '../../../core/application/ports/user.repository';
import { User, UserRole } from '../../../core/domain/user.entity';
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
  ) {}

  async findById(params: FindUserParams): Promise<User | null> {
    const row = await this.repo.findOne({
      where: { id: params.id, tenantId: params.tenantId },
    });
    return row ? this.toDomain(row) : null;
  }

  async findByEmail(params: FindUserByEmailParams): Promise<User | null> {
    const row = await this.repo.findOne({
      where: { email: params.email, tenantId: params.tenantId },
    });
    return row ? this.toDomain(row) : null;
  }

  async create(params: CreateUserParams): Promise<User> {
    const row = await this.repo.save(
      this.repo.create({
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
    return this.repo.count({ where: { tenantId: params.tenantId } });
  }

  async list(params: ListUsersParams): Promise<User[]> {
    const rows = await this.repo.find({
      where: { tenantId: params.tenantId },
      order: { createdAt: 'ASC' },
    });
    return rows.map((row) => this.toDomain(row));
  }

  async updateRole(params: UpdateUserRoleParams): Promise<User | null> {
    const row = await this.repo.findOne({
      where: { id: params.id, tenantId: params.tenantId },
    });
    if (!row) {
      return null;
    }
    row.role = toRoleColumn(params.role);
    const saved = await this.repo.save(row);
    return this.toDomain(saved);
  }

  async delete(params: DeleteUserParams): Promise<void> {
    await this.repo.delete({ id: params.id, tenantId: params.tenantId });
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
