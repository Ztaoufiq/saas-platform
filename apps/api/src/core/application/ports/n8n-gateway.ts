export interface TriggerN8nWorkflowParams {
  webhookUrl: string;
  tenantId: string;
  eventType: string;
  payload: Record<string, unknown>;
}

export interface N8nWorkflowResult {
  success: boolean;
  executionId?: string;
  error?: string;
}

export interface N8nGateway {
  triggerWorkflow(params: TriggerN8nWorkflowParams): Promise<N8nWorkflowResult>;
}

export const N8N_GATEWAY = Symbol('N8N_GATEWAY');
