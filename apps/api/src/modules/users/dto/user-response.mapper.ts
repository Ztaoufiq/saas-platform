import { User } from '../../../core/domain/user.entity';

export interface UserResponseDto {
  id: string;
  tenantId: string;
  email: string;
  displayName: string;
  role: string;
  createdAt: Date;
}

export function toUserResponseDto(user: User): UserResponseDto {
  return {
    id: user.id,
    tenantId: user.tenantId,
    email: user.email,
    displayName: user.displayName,
    role: user.role,
    createdAt: user.createdAt,
  };
}
