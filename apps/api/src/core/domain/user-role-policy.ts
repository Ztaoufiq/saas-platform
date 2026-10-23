import { ForbiddenError } from '../errors/domain-error';
import { UserRole } from './user.entity';

export class UserRolePolicy {
  static resolveRegistrationRole(userCount: number): UserRole {
    if (userCount === 0) {
      return UserRole.Owner;
    }
    return UserRole.Member;
  }

  static assertCanDemote(
    role: UserRole,
    nextRole: UserRole,
    ownerCount: number,
  ): void {
    if (
      role === UserRole.Owner &&
      nextRole !== UserRole.Owner &&
      ownerCount <= 1
    ) {
      throw new ForbiddenError(
        'User',
        'Impossible de retirer le dernier owner du tenant',
      );
    }
  }

  static assertCanRemove(role: UserRole, ownerCount: number): void {
    if (role === UserRole.Owner && ownerCount <= 1) {
      throw new ForbiddenError(
        'User',
        'Impossible de retirer le dernier owner du tenant',
      );
    }
  }
}
