import { SetMetadata } from '@nestjs/common';

export type UserRole = 'owner' | 'admin' | 'member';

export const ROLES_KEY = 'roles';

export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES_KEY, roles);
