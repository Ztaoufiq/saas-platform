import { User } from '../../domain/user.entity';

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
  role: string;
}

export interface UserRepository {
  findById(params: FindUserParams): Promise<User | null>;
  findByEmail(params: FindUserByEmailParams): Promise<User | null>;
  create(params: CreateUserParams): Promise<User>;
}

export const USER_REPOSITORY = Symbol('USER_REPOSITORY');
