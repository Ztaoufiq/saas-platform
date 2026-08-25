import { Processor, WorkerHost } from '@nestjs/bullmq';
import { Inject, Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import { QUEUES } from '@saas/shared';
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
  ) {
    super();
  }

  async process(job: Job<EmailMessage>): Promise<void> {
    await this.emailSender.send(job.data);
    this.logger.log({
      message: 'Email sent',
      jobId: job.id,
      to: maskEmail(job.data.to),
      subject: job.data.subject,
    });
  }
}
