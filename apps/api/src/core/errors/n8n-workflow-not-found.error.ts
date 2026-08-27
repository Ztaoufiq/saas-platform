import { NotFoundError } from './domain-error';

export class N8nWorkflowNotFoundError extends NotFoundError {
  constructor(id: string) {
    // Entity label matches the prefix used by the n8n workflow domain errors
    // (e.g. N8N_WORKFLOW.FORBIDDEN) so every code is consistent.
    super('N8N_WORKFLOW', id);
    this.name = 'N8nWorkflowNotFoundError';
  }
}
