import { Injectable, Logger } from '@nestjs/common';
import type { EmailMessage } from '../../core/application/ports/email-queue';
import type { EmailSender } from '../../core/application/ports/email-sender';
import { maskEmail } from '../../common/utils/mask-email';

@Injectable()
export class LoggerEmailSender implements EmailSender {
  private readonly logger = new Logger(LoggerEmailSender.name);

  async send(message: EmailMessage): Promise<void> {
    this.logger.log({
      message: 'Email logged (stub)',
      to: maskEmail(message.to),
      subject: message.subject,
    });
  }
}
