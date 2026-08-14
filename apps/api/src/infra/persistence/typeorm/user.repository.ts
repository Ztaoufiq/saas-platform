import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { randomUUID } from 'node:crypto';
import { Repository } from 'typeorm';
import {
  CreateUserParams,
  FindUserByEmailParams,
  FindUserParams,
  UserRepository,
} from '../../../core/application/ports/user.repository';
import { User, UserRole } from '../../../core/domain/user.entity';
import { UserEntity, UserRoleColumn } from './user.entity';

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
        role: params.role as UserRoleColumn,
      }),
    );
    return this.toDomain(row);
  }

  private toDomain(row: UserEntity): User {
    return User.create({
      id: row.id,
      tenantId: row.tenantId,
      email: row.email,
      displayName: row.displayName,
      role: row.role as unknown as UserRole,
      createdAt: row.createdAt,
    });
  }
}
