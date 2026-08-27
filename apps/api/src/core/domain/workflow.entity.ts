import { TenantId } from './tenant.entity';

export type WorkflowId = string;

export class Workflow {
  private constructor(
    public readonly id: WorkflowId,
    public readonly tenantId: TenantId,
    public readonly name: string,
    public readonly n8nWorkflowId: string,
    public readonly webhookUrl: string,
    public readonly eventType: string,
    public readonly isActive: boolean,
    public readonly createdAt: Date,
    public readonly updatedAt: Date,
  ) {}

  static create(props: {
    id: WorkflowId;
    tenantId: TenantId;
    name: string;
    n8nWorkflowId: string;
    webhookUrl: string;
    eventType: string;
    isActive?: boolean;
    createdAt?: Date;
    updatedAt?: Date;
  }): Workflow {
    const now = new Date();
    return new Workflow(
      props.id,
      props.tenantId,
      props.name,
      props.n8nWorkflowId,
      props.webhookUrl,
      props.eventType,
      props.isActive ?? true,
      props.createdAt ?? now,
      props.updatedAt ?? now,
    );
  }
}
