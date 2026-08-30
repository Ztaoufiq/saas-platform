import type { Workflow } from '../../domain/workflow.entity';
import type { WorkflowRepository } from '../ports/workflow.repository';
import { MAX_LIMIT, type CursorPage, type CursorParams } from '../ports/pagination';

export class ListWorkflowsUseCase {
  constructor(private readonly workflowRepository: WorkflowRepository) {}

  async execute(params: CursorParams): Promise<CursorPage<Workflow>> {
    const limit = Math.min(Math.max(params.limit, 1), MAX_LIMIT);
    return this.workflowRepository.list({ ...params, limit });
  }
}
