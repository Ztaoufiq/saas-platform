import { ForbiddenError } from '../errors/domain-error';
import { UserRolePolicy } from './user-role-policy';
import { UserRole } from './user.entity';

describe('UserRolePolicy', () => {
  describe('resolveRegistrationRole', () => {
    it('returns Owner if userCount === 0', () => {
      expect(UserRolePolicy.resolveRegistrationRole(0)).toBe(UserRole.Owner);
    });

    it('returns Member if userCount >= 1', () => {
      expect(UserRolePolicy.resolveRegistrationRole(1)).toBe(UserRole.Member);
      expect(UserRolePolicy.resolveRegistrationRole(5)).toBe(UserRole.Member);
    });
  });

  describe('assertCanDemote', () => {
    it('throws if demoting last owner', () => {
      expect(() =>
        UserRolePolicy.assertCanDemote(UserRole.Owner, UserRole.Admin, 1),
      ).toThrow(ForbiddenError);
      expect(() =>
        UserRolePolicy.assertCanDemote(UserRole.Owner, UserRole.Admin, 1),
      ).toThrow('Impossible de retirer le dernier owner du tenant');
    });

    it('allows demoting if there are >= 2 owners', () => {
      expect(() =>
        UserRolePolicy.assertCanDemote(UserRole.Owner, UserRole.Admin, 2),
      ).not.toThrow();
    });

    it('allows if target is not owner', () => {
      expect(() =>
        UserRolePolicy.assertCanDemote(UserRole.Admin, UserRole.Member, 1),
      ).not.toThrow();
    });
  });

  describe('assertCanRemove', () => {
    it('throws if removing last owner', () => {
      expect(() =>
        UserRolePolicy.assertCanRemove(UserRole.Owner, 1),
      ).toThrow(ForbiddenError);
      expect(() =>
        UserRolePolicy.assertCanRemove(UserRole.Owner, 1),
      ).toThrow('Impossible de retirer le dernier owner du tenant');
    });

    it('allows removing owner if there are >= 2 owners', () => {
      expect(() =>
        UserRolePolicy.assertCanRemove(UserRole.Owner, 2),
      ).not.toThrow();
    });
  });
});
