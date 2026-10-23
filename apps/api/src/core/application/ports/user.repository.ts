import type { User } from '../../domain/user.entity';
import type { CursorPage, CursorParams } from './pagination';

export interface FindUserParams {
  tenantId: string;
  id: string;
}

export interface FindUserByEmailParams {
  tenantId: string;
  email: string;
}

export interface CountUsersByTenantParams {
  tenantId: string;
}

export interface CountOwnersByTenantParams {
  tenantId: string;
}

export interface DeleteUserParams {
  tenantId: string;
  id: string;
}

export interface UserRepository {
  findById(params: FindUserParams): Promise<User | null>;
  findByEmail(params: FindUserByEmailParams): Promise<User | null>;
  save(user: User): Promise<User>;
  countByTenant(params: CountUsersByTenantParams): Promise<number>;
  countOwnersByTenant(params: CountOwnersByTenantParams): Promise<number>;
  list(params: CursorParams): Promise<CursorPage<User>>;
  delete(params: DeleteUserParams): Promise<void>;
}

export const USER_REPOSITORY = Symbol('USER_REPOSITORY');
