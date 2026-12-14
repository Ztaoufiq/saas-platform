import type { SESv2Client } from '@aws-sdk/client-sesv2';
import type { ConfigService } from '@nestjs/config';
import type { EmailSender } from '../../core/application/ports/email-sender';
import { EmailProvider } from '../../config/email-provider';
import { LoggerEmailSender } from './logger-email.sender';
import { SesEmailSender } from './ses-email.sender';
import { SmtpEmailSender } from './smtp-email.sender';

export interface CreateEmailSenderDeps {
  sesClient?: SESv2Client;
}

/**
 * Shared EMAIL_SENDER factory used by QueueModule and WorkerModule so email
 * delivery behaves identically in both deployments.
 *
 * Provider selection:
 * - explicit `ses` → SesEmailSender (requires the AWS SES client)
 * - explicit `smtp` → SmtpEmailSender
 * - explicit `logger` → LoggerEmailSender
 * - absent (dev/test compatibility) → SMTP when `email.smtp.host` is set,
 *   otherwise the logger sender.
 */
export function createEmailSender(
  config: ConfigService,
  deps: CreateEmailSenderDeps = {},
): EmailSender {
  const provider = config.get<EmailProvider | undefined>('email.provider');

  switch (provider) {
    case EmailProvider.Ses:
      if (!deps.sesClient) {
        throw new Error(
          'EMAIL_PROVIDER=ses requires an AWS SES client (@Inject AWS_SES_CLIENT)',
        );
      }
      return new SesEmailSender(deps.sesClient, config);
    case EmailProvider.Smtp:
      return new SmtpEmailSender(config);
    case EmailProvider.Logger:
      return new LoggerEmailSender();
    default:
      break;
  }

  const smtpHost = config.get<string>('email.smtp.host');
  if (smtpHost) {
    return new SmtpEmailSender(config);
  }
  return new LoggerEmailSender();
}
