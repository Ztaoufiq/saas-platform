import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { QUEUES } from '@saas/shared';
import {
  CORRELATION_CONTEXT,
  type CorrelationContext,
} from '../../core/application/ports/correlation-context';
import {
  METRICS_COLLECTOR,
  type MetricsCollector,
} from '../../core/application/ports/metrics-collector.port';
import type { EmailMessage } from '../../core/application/ports/email-queue';
import {
  EMAIL_SENDER,
  type EmailSender,
} from '../../core/application/ports/email-sender';
import { maskEmail } from '../../common/utils/mask-email';

@Processor(QUEUES.EMAIL)
export class EmailProcessor extends WorkerHost {
  private readonly logger = new Logger(EmailProcessor.name);

  constructor(
    @Inject(EMAIL_SENDER)
    private readonly emailSender: EmailSender,
    @Inject(METRICS_COLLECTOR)
    private readonly metrics: MetricsCollector,
    @Inject(CORRELATION_CONTEXT)
    private readonly correlationContext: CorrelationContext,
  ) {
    super();
  }

  async process(
    job: Job<EmailMessage & { correlationId?: string }>,
  ): Promise<void> {
    const correlationId = job.data?.correlationId;
    const execute = async (): Promise<void> => {
      try {
        await this.emailSender.send(job.data);
        this.logger.log({
          message: 'Email sent',
          jobId: job.id,
          to: maskEmail(job.data.to),
          subject: job.data.subject,
          correlationId: correlationId ?? undefined,
        });
        this.metrics.recordJobProcessed(QUEUES.EMAIL, 'completed');
        this.metrics.recordEmailSent();
      } catch (error) {
        const category = this.metrics.categorizeError(error);
        this.metrics.recordJobFailed(QUEUES.EMAIL, category);
        this.metrics.recordEmailFailed(category);
        throw error;
      }
    };

    return correlationId
      ? this.correlationContext.runWithCorrelationId(correlationId, execute)
      : execute();
  }
}
