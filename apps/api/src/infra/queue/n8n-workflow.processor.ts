import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { QUEUES } from '@saas/shared';
import {
  CORRELATION_CONTEXT,
  type CorrelationContext,
} from '../../core/application/ports/correlation-context';
import type { DomainEvent } from '../../core/application/ports/domain-event-publisher';
import type { N8nGateway } from '../../core/application/ports/n8n-gateway';
import { N8N_GATEWAY } from '../../core/application/ports/n8n-gateway';
import type { WorkflowRepository } from '../../core/application/ports/workflow.repository';
import { WORKFLOW_REPOSITORY } from '../../core/application/ports/workflow.repository';
import {
  METRICS_COLLECTOR,
  type MetricsCollector,
} from '../../core/application/ports/metrics-collector.port';

@Processor(QUEUES.N8N)
export class N8nWorkflowProcessor extends WorkerHost {
  private readonly logger = new Logger(N8nWorkflowProcessor.name);

  constructor(
    @Inject(WORKFLOW_REPOSITORY)
    private readonly workflowRepository: WorkflowRepository,
    @Inject(N8N_GATEWAY)
    private readonly n8nGateway: N8nGateway,
    @Inject(METRICS_COLLECTOR)
    private readonly metrics: MetricsCollector,
    @Inject(CORRELATION_CONTEXT)
    private readonly correlationContext: CorrelationContext,
  ) {
    super();
  }

  async process(job: Job<DomainEvent>): Promise<void> {
    const correlationId = job.data?.correlationId;
    const execute = async (): Promise<void> => {
      try {
        const { type, tenantId } = job.data;

        const workflows =
          await this.workflowRepository.findActiveByEventType({
            tenantId,
            eventType: type,
          });

        if (workflows.length === 0) {
          return;
        }

        this.logger.log({
          message: 'Triggering n8n workflows for domain event',
          jobId: job.id,
          eventType: type,
          tenantId,
          workflowCount: workflows.length,
          correlationId: correlationId ?? undefined,
        });

        const results = await Promise.allSettled(
          workflows.map((workflow) => {
            const rawPayload = job.data.payload;
            const payload =
              typeof rawPayload === 'object' && rawPayload !== null
                ? rawPayload
                : {};
            return this.n8nGateway.triggerWorkflow({
              webhookUrl: workflow.webhookUrl,
              tenantId,
              eventType: type,
              payload,
            });
          }),
        );

        const succeeded = results.filter(
          (r) => r.status === 'fulfilled' && r.value.success,
        ).length;
        const failed = results.length - succeeded;

        this.logger.log({
          message: 'n8n workflow triggers completed',
          jobId: job.id,
          succeeded,
          failed,
          correlationId: correlationId ?? undefined,
        });

        this.metrics.recordJobProcessed(QUEUES.N8N, 'completed');
      } catch (error) {
        this.metrics.recordJobFailed(
          QUEUES.N8N,
          this.metrics.categorizeError(error),
        );
        throw error;
      }
    };

    return correlationId
      ? this.correlationContext.runWithCorrelationId(correlationId, execute)
      : execute();
  }
}
