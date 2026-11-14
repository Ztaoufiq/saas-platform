import { randomUUID } from 'node:crypto';
import { AggregateRoot } from './aggregate-root';
import { DOMAIN_EVENT_TYPES } from './domain-event';
import { TenantId } from './tenant.entity';

export type ProjectId = string;

export class Project extends AggregateRoot {
  private constructor(
    public readonly id: ProjectId,
    public readonly tenantId: TenantId,
    public name: string,
    public slug: string,
    public description: string | null,
    public readonly createdAt: Date,
    public updatedAt: Date,
    public version: number,
  ) {
    super();
  }

  static create(props: {
    id?: ProjectId;
    tenantId: TenantId;
    name: string;
    slug: string;
    description?: string | null;
    createdAt?: Date;
    updatedAt?: Date;
    version?: number;
  }): Project {
    const createdAt = props.createdAt ?? new Date();
    const updatedAt = props.updatedAt ?? createdAt;
    const version = props.version ?? 0;
    return new Project(
      props.id ?? randomUUID(),
      props.tenantId,
      props.name,
      props.slug,
      props.description ?? null,
      createdAt,
      updatedAt,
      version,
    );
  }

  static open(props: {
    id?: ProjectId;
    tenantId: TenantId;
    name: string;
    slug: string;
    description?: string | null;
    createdAt?: Date;
    updatedAt?: Date;
    version?: number;
  }): Project {
    const project = Project.create(props);
    project.record({
      type: DOMAIN_EVENT_TYPES.PROJECT_CREATED,
      tenantId: project.tenantId,
      occurredAt: new Date().toISOString(),
      payload: {
        projectId: project.id,
        name: project.name,
        slug: project.slug,
      },
    });
    return project;
  }

  rename(name: string, now: Date = new Date()): void {
    if (this.name === name) {
      return;
    }
    this.name = name;
    this.updatedAt = now;
  }

  changeSlug(slug: string, now: Date = new Date()): void {
    if (this.slug === slug) {
      return;
    }
    this.slug = slug;
    this.updatedAt = now;
  }

  updateDescription(description: string | null, now: Date = new Date()): void {
    if (this.description === description) {
      return;
    }
    this.description = description;
    this.updatedAt = now;
  }
}
