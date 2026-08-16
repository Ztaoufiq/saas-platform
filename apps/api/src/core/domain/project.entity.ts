import { TenantId } from './tenant.entity';

export type ProjectId = string;

export class Project {
  private constructor(
    public readonly id: ProjectId,
    public readonly tenantId: TenantId,
    public readonly name: string,
    public readonly slug: string,
    public readonly description: string | null,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
  ) {}

  static create(props: {
    id: ProjectId;
    tenantId: TenantId;
    name: string;
    slug: string;
    description?: string | null;
    createdAt?: Date;
    updatedAt?: Date;
  }): Project {
    const now = new Date();
    return new Project(
      props.id,
      props.tenantId,
      props.name,
      props.slug,
      props.description ?? null,
      props.createdAt ?? now,
      props.updatedAt ?? now,
    );
  }
}
