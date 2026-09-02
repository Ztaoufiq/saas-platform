import { Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import { QUEUES } from '@saas/shared';
import { AuditProcessor } from '../queue/audit.processor';
import { EmailProcessor } from '../queue/email.processor';

@Injectable()
export class WorkerLifecycleLogger implements OnApplicationBootstrap {
  private readonly logger = new Logger(WorkerLifecycleLogger.name);

  constructor(
    private readonly auditProcessor: AuditProcessor,
    private readonly emailProcessor: EmailProcessor,
  ) {}

  onApplicationBootstrap() {
    this.logger.log({
      message: 'Worker started — consuming queues',
      workers: [
        { name: AuditProcessor.name, queue: QUEUES.AUDIT },
        { name: EmailProcessor.name, queue: QUEUES.EMAIL },
      ],
    });
  }
}
