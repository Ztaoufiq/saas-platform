import { Injectable, Logger } from '@nestjs/common';
import type { EmailMessage } from '../../core/application/ports/email-queue';
import type { EmailSender } from '../../core/application/ports/email-sender';

@Injectable()
export class LoggerEmailSender implements EmailSender {
  private readonly logger = new Logger(LoggerEmailSender.name);

  async send(message: EmailMessage): Promise<void> {
    this.logger.log(`[email] to=${message.to} subject=${message.subject}`);
  }
}
