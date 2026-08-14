import { TenantId } from './tenant.entity';

export type UserId = string;

export enum UserRole {
  Owner = 'owner',
  Admin = 'admin',
  Member = 'member',
}

export class User {
  private constructor(
    public readonly id: UserId,
    public readonly tenantId: TenantId,
    public readonly email: string,
    public readonly displayName: string,
    public readonly role: UserRole,
    public readonly createdAt: Date,
  ) {}

  static create(props: {
    id: UserId;
    tenantId: TenantId;
    email: string;
    displayName: string;
    role: UserRole;
    createdAt?: Date;
  }): User {
    return new User(
      props.id,
      props.tenantId,
      props.email,
      props.displayName,
      props.role,
      props.createdAt ?? new Date(),
    );
  }
}
