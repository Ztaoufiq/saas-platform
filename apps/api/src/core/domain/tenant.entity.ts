export type TenantId = string;

export class Tenant {
  private constructor(
    public readonly id: TenantId,
    public readonly name: string,
    public readonly slug: string,
    public readonly createdAt: Date,
  ) {}

  static create(props: {
    id: TenantId;
    name: string;
    slug: string;
    createdAt?: Date;
  }): Tenant {
    return new Tenant(props.id, props.name, props.slug, props.createdAt ?? new Date());
  }
}
