import type { Workflow } from '../../domain/workflow.entity';
import { N8nWorkflowNotFoundError } from '../../errors/n8n-workflow-not-found.error';
import type { AuditGateway } from '../ports/audit-gateway';
import type { WorkflowRepository } from '../ports/workflow.repository';

export class ToggleWorkflowStatusUseCase {
  constructor(
    private readonly workflowRepository: WorkflowRepository,
    private readonly auditGateway: AuditGateway,
  ) {}

  async execute(input: {
    tenantId: string;
    actorId: string;
    workflowId: string;
  }): Promise<Workflow> {
    const existing = await this.workflowRepository.findById({
      tenantId: input.tenantId,
      id: input.workflowId,
    });

    if (!existing) {
      throw new N8nWorkflowNotFoundError(input.workflowId);
    }

    const workflow = await this.workflowRepository.toggleActive({
      tenantId: input.tenantId,
      id: input.workflowId,
    });

    await this.auditGateway.emit({
      tenantId: input.tenantId,
      actorId: input.actorId,
      action: 'UPDATE',
      resource: 'n8n_workflow',
      payload: { workflowId: workflow.id, isActive: workflow.isActive },
    });

    return workflow;
  }
}
