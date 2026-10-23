import { randomUUID } from 'node:crypto';
import { ForbiddenError } from '../errors/domain-error';
import { AggregateRoot } from './aggregate-root';
import { DOMAIN_EVENT_TYPES } from './domain-event';
import { TenantId } from './tenant.entity';

export type UserId = string;

export enum UserRole {
  Owner = 'owner',
  Admin = 'admin',
  Member = 'member',
}

export class User extends AggregateRoot {
  private constructor(
    public readonly id: UserId,
    public readonly tenantId: TenantId,
    public readonly email: string,
    public readonly displayName: string,
    public role: UserRole,
    public readonly createdAt: Date,
    public updatedAt: Date,
    public version: number,
  ) {
    super();
  }

  static create(props: {
    id?: UserId;
    tenantId: TenantId;
    email: string;
    displayName: string;
    role: UserRole;
    createdAt?: Date;
    updatedAt?: Date;
    version?: number;
  }): User {
    const createdAt = props.createdAt ?? new Date();
    const updatedAt = props.updatedAt ?? createdAt;
    const version = props.version ?? 0;
    return new User(
      props.id ?? randomUUID(),
      props.tenantId,
      props.email,
      props.displayName,
      props.role,
      createdAt,
      updatedAt,
      version,
    );
  }

  static register(props: {
    id?: UserId;
    tenantId: TenantId;
    email: string;
    displayName: string;
    role: UserRole;
    createdAt?: Date;
    updatedAt?: Date;
    version?: number;
  }): User {
    const user = User.create(props);
    user.record({
      type: DOMAIN_EVENT_TYPES.USER_REGISTERED,
      tenantId: user.tenantId,
      occurredAt: new Date().toISOString(),
      payload: { userId: user.id, email: user.email, role: user.role },
    });
    return user;
  }

  assertCanChangeRoleBy(actor: User): void {
    if (actor.role !== UserRole.Owner && actor.role !== UserRole.Admin) {
      throw new ForbiddenError(
        'User',
        'Seul un owner ou un admin peut modifier les rôles',
      );
    }
    if (actor.id === this.id) {
      throw new ForbiddenError('User', 'Impossible de modifier son propre rôle');
    }
  }

  assertCanBeRemovedBy(actor: User): void {
    if (actor.role !== UserRole.Owner && actor.role !== UserRole.Admin) {
      throw new ForbiddenError(
        'User',
        'Seul un owner ou un admin peut retirer des membres',
      );
    }
    if (actor.id === this.id) {
      throw new ForbiddenError('User', 'Impossible de se retirer soi-même');
    }
    if (this.role === UserRole.Owner && actor.role !== UserRole.Owner) {
      throw new ForbiddenError('User', 'Un admin ne peut pas retirer un owner');
    }
  }

  assertCanBeInvitedBy(actor: User): void {
    if (actor.role !== UserRole.Owner && actor.role !== UserRole.Admin) {
      throw new ForbiddenError(
        'User',
        "Seul un owner ou un admin peut inviter des membres",
      );
    }
    if (actor.id === this.id) {
      throw new ForbiddenError(
        'User',
        "Impossible de s'envoyer une invitation à soi-même",
      );
    }
  }

  changeRoleBy(actor: User, newRole: UserRole, now: Date = new Date()): void {
    this.assertCanChangeRoleBy(actor);

    if (this.role === UserRole.Owner && actor.role !== UserRole.Owner) {
      throw new ForbiddenError('User', 'Un admin ne peut pas modifier un owner');
    }

    if (newRole === UserRole.Owner && actor.role !== UserRole.Owner) {
      throw new ForbiddenError(
        'User',
        'Un admin ne peut pas attribuer le rôle owner',
      );
    }

    if (newRole === this.role) {
      return;
    }

    this.role = newRole;
    this.updatedAt = now;
  }
}
