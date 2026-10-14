import { randomUUID } from 'node:crypto';
import { ForbiddenError } from '../errors/domain-error';
import { AggregateRoot } from './aggregate-root';
import { TenantId } from './tenant.entity';

export type WorkflowId = string;

export class Workflow extends AggregateRoot {
  private constructor(
    public readonly id: WorkflowId,
    public readonly tenantId: TenantId,
    public readonly name: string,
    public readonly n8nWorkflowId: string,
    public readonly webhookUrl: string,
    public readonly eventType: string,
    public readonly createdAt: Date,
    public isActive: boolean,
    public updatedAt: Date,
    public version: number,
  ) {
    super();
  }

  static create(props: {
    id?: WorkflowId;
    tenantId: TenantId;
    name: string;
    n8nWorkflowId: string;
    webhookUrl: string;
    eventType: string;
    isActive?: boolean;
    createdAt?: Date;
    updatedAt?: Date;
    version?: number;
  }): Workflow {
    const now = new Date();
    return new Workflow(
      props.id ?? randomUUID(),
      props.tenantId,
      props.name,
      props.n8nWorkflowId,
      props.webhookUrl,
      props.eventType,
      props.createdAt ?? now,
      props.isActive ?? true,
      props.updatedAt ?? now,
      props.version ?? 0,
    );
  }

  activate(): void {
    if (this.isActive) {
      return;
    }
    this.isActive = true;
    this.touch();
  }

  deactivate(): void {
    if (!this.isActive) {
      return;
    }
    this.isActive = false;
    this.touch();
  }

  toggle(): void {
    if (this.isActive) {
      this.deactivate();
    } else {
      this.activate();
    }
  }

  assertTriggerable(): void {
    if (!this.isActive) {
      throw new ForbiddenError('N8N_WORKFLOW', 'Workflow is inactive');
    }
  }

  private touch(): void {
    this.updatedAt = new Date();
  }
}
