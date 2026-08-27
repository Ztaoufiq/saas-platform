import { Module } from '@nestjs/common';
import { AUDIT_GATEWAY } from '../../core/application/ports/audit-gateway';
import type { AuditGateway } from '../../core/application/ports/audit-gateway';
import { N8N_GATEWAY } from '../../core/application/ports/n8n-gateway';
import type { N8nGateway } from '../../core/application/ports/n8n-gateway';
import { WORKFLOW_REPOSITORY } from '../../core/application/ports/workflow.repository';
import type { WorkflowRepository } from '../../core/application/ports/workflow.repository';
import { CreateWorkflowUseCase } from '../../core/application/use-cases/create-workflow.use-case';
import { ListWorkflowsUseCase } from '../../core/application/use-cases/list-workflows.use-case';
import { ToggleWorkflowStatusUseCase } from '../../core/application/use-cases/toggle-workflow-status.use-case';
import { TriggerWorkflowUseCase } from '../../core/application/use-cases/trigger-workflow.use-case';
import {
  HttpN8nGateway,
  N8N_HTTP_CLIENT,
} from '../../infra/n8n/n8n-workflow.gateway';
import type { HttpClient } from '../../infra/n8n/n8n-workflow.gateway';
import { QueueModule } from '../../infra/queue/queue.module';
import { N8nWorkflowProcessor } from '../../infra/queue/n8n-workflow.processor';
import { N8nController } from './n8n.controller';
import { N8nWebhookController } from './n8n-webhook.controller';

@Module({
  imports: [QueueModule],
  controllers: [N8nController, N8nWebhookController],
  providers: [
    {
      provide: N8N_HTTP_CLIENT,
      useFactory: (): HttpClient => ({
        post: async (url: string, data: unknown, config?: unknown) => {
          const headers =
            (config as { headers?: Record<string, string> })?.headers ?? {
              'Content-Type': 'application/json',
            };
          const response = await fetch(url, {
            method: 'POST',
            headers,
            body: JSON.stringify(data),
          });
          const body = await response.json().catch(() => null);
          return { data: body, status: response.status };
        },
      }),
    },
    { provide: N8N_GATEWAY, useClass: HttpN8nGateway },
    N8nWorkflowProcessor,
    {
      provide: CreateWorkflowUseCase,
      useFactory: (repo: WorkflowRepository, audit: AuditGateway) =>
        new CreateWorkflowUseCase(repo, audit),
      inject: [WORKFLOW_REPOSITORY, AUDIT_GATEWAY],
    },
    {
      provide: ListWorkflowsUseCase,
      useFactory: (repo: WorkflowRepository) => new ListWorkflowsUseCase(repo),
      inject: [WORKFLOW_REPOSITORY],
    },
    {
      provide: TriggerWorkflowUseCase,
      useFactory: (repo: WorkflowRepository, gateway: N8nGateway) =>
        new TriggerWorkflowUseCase(repo, gateway),
      inject: [WORKFLOW_REPOSITORY, N8N_GATEWAY],
    },
    {
      provide: ToggleWorkflowStatusUseCase,
      useFactory: (repo: WorkflowRepository, audit: AuditGateway) =>
        new ToggleWorkflowStatusUseCase(repo, audit),
      inject: [WORKFLOW_REPOSITORY, AUDIT_GATEWAY],
    },
  ],
  exports: [N8N_GATEWAY],
})
export class N8nModule {}