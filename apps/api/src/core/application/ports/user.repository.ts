import { User, UserRole } from '../../domain/user.entity';

export interface FindUserParams {
  tenantId: string;
  id: string;
}

export interface FindUserByEmailParams {
  tenantId: string;
  email: string;
}

export interface CreateUserParams {
  tenantId: string;
  email: string;
  displayName: string;
  role: UserRole;
}

export interface CountUsersByTenantParams {
  tenantId: string;
}

export interface ListUsersParams {
  tenantId: string;
}

export interface UpdateUserRoleParams {
  tenantId: string;
  id: string;
  role: UserRole;
}

export interface DeleteUserParams {
  tenantId: string;
  id: string;
}

export interface UserRepository {
  findById(params: FindUserParams): Promise<User | null>;
  findByEmail(params: FindUserByEmailParams): Promise<User | null>;
  create(params: CreateUserParams): Promise<User>;
  countByTenant(params: CountUsersByTenantParams): Promise<number>;
  list(params: ListUsersParams): Promise<User[]>;
  updateRole(params: UpdateUserRoleParams): Promise<User | null>;
  delete(params: DeleteUserParams): Promise<void>;
}

export const USER_REPOSITORY = Symbol('USER_REPOSITORY');
