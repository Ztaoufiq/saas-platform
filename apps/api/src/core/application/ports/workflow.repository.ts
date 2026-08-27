import type { Workflow } from '../../domain/workflow.entity';

export interface FindWorkflowParams {
  tenantId: string;
  id: string;
}

export interface ListWorkflowsParams {
  tenantId: string;
}

export interface CreateWorkflowParams {
  tenantId: string;
  name: string;
  n8nWorkflowId: string;
  webhookUrl: string;
  eventType: string;
}

export interface ToggleWorkflowParams {
  tenantId: string;
  id: string;
}

export interface FindActiveByEventTypeParams {
  tenantId: string;
  eventType: string;
}

export interface WorkflowRepository {
  findById(params: FindWorkflowParams): Promise<Workflow | null>;
  list(params: ListWorkflowsParams): Promise<Workflow[]>;
  create(params: CreateWorkflowParams): Promise<Workflow>;
  toggleActive(params: ToggleWorkflowParams): Promise<Workflow>;
  findActiveByEventType(params: FindActiveByEventTypeParams): Promise<Workflow[]>;
}

export const WORKFLOW_REPOSITORY = Symbol('WORKFLOW_REPOSITORY');
