import { Workflow } from '../../domain/workflow.entity';
import type { AuditGateway } from '../ports/audit-gateway';
import type { WorkflowRepository } from '../ports/workflow.repository';

export class CreateWorkflowUseCase {
  constructor(
    private readonly workflowRepository: WorkflowRepository,
    private readonly auditGateway: AuditGateway,
  ) {}

  async execute(input: {
    tenantId: string;
    actorId: string;
    name: string;
    n8nWorkflowId: string;
    webhookUrl: string;
    eventType: string;
  }): Promise<Workflow> {
    const workflow = Workflow.create({
      tenantId: input.tenantId,
      name: input.name,
      n8nWorkflowId: input.n8nWorkflowId,
      webhookUrl: input.webhookUrl,
      eventType: input.eventType,
    });
    const saved = await this.workflowRepository.save(workflow);

    await this.auditGateway.emit({
      tenantId: input.tenantId,
      actorId: input.actorId,
      action: 'CREATE',
      resource: 'n8n_workflow',
      payload: { workflowId: saved.id },
    });

    return saved;
  }
}
