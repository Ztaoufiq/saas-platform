export type TenantId = string;

export class Tenant {
  private constructor(
    public readonly id: TenantId,
    public readonly name: string,
    public readonly slug: string,
    public readonly emailDomain: string | null,
    public readonly createdAt: Date,
  ) {}

  static create(props: {
    id: TenantId;
    name: string;
    slug: string;
    emailDomain?: string | null;
    createdAt?: Date;
  }): Tenant {
    return new Tenant(
      props.id,
      props.name,
      props.slug,
      props.emailDomain ?? null,
      props.createdAt ?? new Date(),
    );
  }
}
