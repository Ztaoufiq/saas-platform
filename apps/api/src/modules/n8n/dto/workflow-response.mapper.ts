import type { Workflow } from '../../../core/domain/workflow.entity';
import type { N8nWorkflowResult } from '../../../core/application/ports/n8n-gateway';
import {
  N8nWorkflowResultDto,
  WorkflowResponseDto,
} from './workflow-response.dto';

export function toWorkflowResponseDto(workflow: Workflow): WorkflowResponseDto {
  return {
    id: workflow.id,
    tenantId: workflow.tenantId,
    name: workflow.name,
    n8nWorkflowId: workflow.n8nWorkflowId,
    webhookUrl: workflow.webhookUrl,
    eventType: workflow.eventType,
    isActive: workflow.isActive,
    createdAt: workflow.createdAt,
    updatedAt: workflow.updatedAt,
  };
}

export function toN8nWorkflowResultDto(
  result: N8nWorkflowResult,
): N8nWorkflowResultDto {
  return {
    success: result.success,
    executionId: result.executionId,
    error: result.error,
  };
}