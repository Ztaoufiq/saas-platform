import { ForbiddenError } from '../../errors/domain-error';
import { N8nWorkflowNotFoundError } from '../../errors/n8n-workflow-not-found.error';
import type { N8nGateway, N8nWorkflowResult } from '../ports/n8n-gateway';
import type { WorkflowRepository } from '../ports/workflow.repository';
import { isSafeWebhookUrl } from '../utils/is-safe-webhook-url';

export class TriggerWorkflowUseCase {
  constructor(
    private readonly workflowRepository: WorkflowRepository,
    private readonly n8nGateway: N8nGateway,
  ) {}

  async execute(input: {
    tenantId: string;
    workflowId: string;
    payload: Record<string, unknown>;
  }): Promise<N8nWorkflowResult> {
    const workflow = await this.workflowRepository.findById({
      tenantId: input.tenantId,
      id: input.workflowId,
    });

    if (!workflow) {
      throw new N8nWorkflowNotFoundError(input.workflowId);
    }

    if (!workflow.isActive) {
      throw new ForbiddenError('N8N_WORKFLOW', 'Workflow is inactive');
    }

    // Defense in depth: re-check the stored URL before any outbound call
    // (SSRF guard, in case the value was tampered with in the database).
    if (!isSafeWebhookUrl(workflow.webhookUrl)) {
      throw new ForbiddenError('N8N_WORKFLOW', 'Unsafe webhook URL');
    }

    return this.n8nGateway.triggerWorkflow({
      webhookUrl: workflow.webhookUrl,
      tenantId: input.tenantId,
      eventType: workflow.eventType,
      payload: input.payload,
    });
  }
}