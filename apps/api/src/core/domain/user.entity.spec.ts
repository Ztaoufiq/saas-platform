import { ForbiddenError } from '../errors/domain-error';
import { DOMAIN_EVENT_TYPES } from './domain-event';
import { User, UserRole } from './user.entity';

describe('User', () => {
  describe('create', () => {
    it('creates user with defaults and no event', () => {
      const user = User.create({
        tenantId: 'tenant-1',
        email: 'john@acme.com',
        displayName: 'John Doe',
        role: UserRole.Member,
      });

      expect(user.id).toEqual(expect.any(String));
      expect(user.version).toBe(0);
      expect(user.updatedAt).toEqual(user.createdAt);
      expect(user.pullDomainEvents()).toHaveLength(0);
    });
  });

  describe('register', () => {
    it('emits user.registered with exact payload', () => {
      const user = User.register({
        id: 'user-1',
        tenantId: 'tenant-1',
        email: 'john@acme.com',
        displayName: 'John Doe',
        role: UserRole.Owner,
      });

      const events = user.pullDomainEvents();
      expect(events).toHaveLength(1);
      expect(events[0]).toMatchObject({
        type: DOMAIN_EVENT_TYPES.USER_REGISTERED,
        tenantId: 'tenant-1',
        payload: { userId: 'user-1', email: 'john@acme.com', role: UserRole.Owner },
      });
      expect(typeof events[0]?.occurredAt).toBe('string');
    });
  });

  describe('changeRoleBy', () => {
    const tenantId = 'tenant-1';
    const owner = User.create({
      id: 'owner-1',
      tenantId,
      email: 'owner@acme.com',
      displayName: 'Owner',
      role: UserRole.Owner,
    });
    const admin = User.create({
      id: 'admin-1',
      tenantId,
      email: 'admin@acme.com',
      displayName: 'Admin',
      role: UserRole.Admin,
    });
    const member = User.create({
      id: 'member-1',
      tenantId,
      email: 'member@acme.com',
      displayName: 'Member',
      role: UserRole.Member,
    });

    it('allows owner to change role', () => {
      const target = User.create({
        id: 'member-2',
        tenantId,
        email: 'm2@acme.com',
        displayName: 'M2',
        role: UserRole.Member,
      });
      const now = new Date('2026-01-01T00:00:00.000Z');
      target.changeRoleBy(owner, UserRole.Admin, now);
      expect(target.role).toBe(UserRole.Admin);
      expect(target.updatedAt).toEqual(now);
    });

    it('allows admin to change member role', () => {
      const target = User.create({
        id: 'member-2',
        tenantId,
        email: 'm2@acme.com',
        displayName: 'M2',
        role: UserRole.Member,
      });
      target.changeRoleBy(admin, UserRole.Member);
      expect(target.role).toBe(UserRole.Member);
    });

    it('prevents admin from changing owner role', () => {
      const target = User.create({
        id: 'owner-2',
        tenantId,
        email: 'o2@acme.com',
        displayName: 'O2',
        role: UserRole.Owner,
      });
      expect(() => target.changeRoleBy(admin, UserRole.Member)).toThrow(
        ForbiddenError,
      );
      expect(() => target.changeRoleBy(admin, UserRole.Member)).toThrow(
        'Un admin ne peut pas modifier un owner',
      );
    });

    it('prevents admin from assigning owner role', () => {
      const target = User.create({
        id: 'member-2',
        tenantId,
        email: 'm2@acme.com',
        displayName: 'M2',
        role: UserRole.Member,
      });
      expect(() => target.changeRoleBy(admin, UserRole.Owner)).toThrow(
        ForbiddenError,
      );
      expect(() => target.changeRoleBy(admin, UserRole.Owner)).toThrow(
        'Un admin ne peut pas attribuer le rôle owner',
      );
    });

    it('prevents self modification', () => {
      expect(() => owner.changeRoleBy(owner, UserRole.Admin)).toThrow(
        'Impossible de modifier son propre rôle',
      );
    });

    it('prevents member from changing roles', () => {
      const target = User.create({
        id: 'member-2',
        tenantId,
        email: 'm2@acme.com',
        displayName: 'M2',
        role: UserRole.Member,
      });
      expect(() => target.changeRoleBy(member, UserRole.Admin)).toThrow(
        'Seul un owner ou un admin peut modifier les rôles',
      );
    });

    it('is idempotent without bumping updatedAt', () => {
      const target = User.create({
        id: 'member-2',
        tenantId,
        email: 'm2@acme.com',
        displayName: 'M2',
        role: UserRole.Admin,
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
      });
      const before = target.updatedAt;
      target.changeRoleBy(owner, UserRole.Admin);
      expect(target.role).toBe(UserRole.Admin);
      expect(target.updatedAt).toEqual(before);
    });
  });

  describe('assertCanBeRemovedBy / assertCanBeInvitedBy', () => {
    const tenantId = 'tenant-1';
    const owner = User.create({
      id: 'owner-1',
      tenantId,
      email: 'owner@acme.com',
      displayName: 'Owner',
      role: UserRole.Owner,
    });
    const admin = User.create({
      id: 'admin-1',
      tenantId,
      email: 'admin@acme.com',
      displayName: 'Admin',
      role: UserRole.Admin,
    });
    const member = User.create({
      id: 'member-1',
      tenantId,
      email: 'member@acme.com',
      displayName: 'Member',
      role: UserRole.Member,
    });

    it('owner/admin can remove members', () => {
      const target = User.create({
        id: 'm2',
        tenantId,
        email: 'm2@acme.com',
        displayName: 'M2',
        role: UserRole.Member,
      });
      expect(() => target.assertCanBeRemovedBy(owner)).not.toThrow();
      expect(() => target.assertCanBeRemovedBy(admin)).not.toThrow();
    });

    it('prevents self removal', () => {
      expect(() => owner.assertCanBeRemovedBy(owner)).toThrow(
        'Impossible de se retirer soi-même',
      );
    });

    it('prevents admin from removing an owner', () => {
      const target = User.create({
        id: 'owner-2',
        tenantId,
        email: 'o2@acme.com',
        displayName: 'O2',
        role: UserRole.Owner,
      });
      expect(() => target.assertCanBeRemovedBy(admin)).toThrow(
        'Un admin ne peut pas retirer un owner',
      );
    });

    it('prevents member from removing', () => {
      const target = User.create({
        id: 'm2',
        tenantId,
        email: 'm2@acme.com',
        displayName: 'M2',
        role: UserRole.Member,
      });
      expect(() => target.assertCanBeRemovedBy(member)).toThrow(
        'Seul un owner ou un admin peut retirer des membres',
      );
    });

    it('owner/admin can invite', () => {
      const target = User.create({
        id: 'm2',
        tenantId,
        email: 'm2@acme.com',
        displayName: 'M2',
        role: UserRole.Member,
      });
      expect(() => target.assertCanBeInvitedBy(owner)).not.toThrow();
      expect(() => target.assertCanBeInvitedBy(admin)).not.toThrow();
    });

    it('prevents self invite', () => {
      expect(() => owner.assertCanBeInvitedBy(owner)).toThrow(
        "Impossible de s'envoyer une invitation à soi-même",
      );
    });

    it('prevents member from inviting', () => {
      const target = User.create({
        id: 'm2',
        tenantId,
        email: 'm2@acme.com',
        displayName: 'M2',
        role: UserRole.Member,
      });
      expect(() => target.assertCanBeInvitedBy(member)).toThrow(
        'Seul un owner ou un admin peut inviter des membres',
      );
    });
  });
});
