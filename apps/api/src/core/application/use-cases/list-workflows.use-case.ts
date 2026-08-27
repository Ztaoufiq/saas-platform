import type { Workflow } from '../../domain/workflow.entity';
import type { WorkflowRepository } from '../ports/workflow.repository';

export class ListWorkflowsUseCase {
  constructor(private readonly workflowRepository: WorkflowRepository) {}

  async execute(input: { tenantId: string }): Promise<Workflow[]> {
    return this.workflowRepository.list(input);
  }
}
