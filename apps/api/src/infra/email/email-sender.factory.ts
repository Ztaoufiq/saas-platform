import type { ConfigService } from '@nestjs/config';
import type { EmailSender } from '../../core/application/ports/email-sender';
import { LoggerEmailSender } from './logger-email.sender';
import { SmtpEmailSender } from './smtp-email.sender';

/**
 * Shared EMAIL_SENDER factory: returns the SMTP sender when SMTP is
 * configured, otherwise the logger (stub) sender. Used by QueueModule and
 * WorkerModule so email delivery behaves identically in both deployments.
 */
export function createEmailSender(config: ConfigService): EmailSender {
  const smtpHost = config.get<string>('email.smtp.host');
  if (smtpHost) {
    return new SmtpEmailSender(config);
  }
  return new LoggerEmailSender();
}