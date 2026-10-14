import type { Workflow } from '../../domain/workflow.entity';
import type { CursorPage, CursorParams } from './pagination';

export interface FindWorkflowParams {
  tenantId: string;
  id: string;
}

export interface FindActiveByEventTypeParams {
  tenantId: string;
  eventType: string;
}

export interface WorkflowRepository {
  findById(params: FindWorkflowParams): Promise<Workflow | null>;
  list(params: CursorParams): Promise<CursorPage<Workflow>>;
  /**
   * Persists a workflow: an insert when `version` is 0, otherwise an
   * optimistic-locked update scoped to `{ id, tenantId, version }` that
   * increments `version`. Returns the reloaded entity. Implementations MUST
   * scope every write to `workflow.tenantId`; an update that matches zero rows
   * is reported as a conflict (fail closed, no existence leak).
   */
  save(workflow: Workflow): Promise<Workflow>;
  findActiveByEventType(params: FindActiveByEventTypeParams): Promise<Workflow[]>;
}

export const WORKFLOW_REPOSITORY = Symbol('WORKFLOW_REPOSITORY');
