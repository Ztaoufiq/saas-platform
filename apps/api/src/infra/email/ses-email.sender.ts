import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';
import { Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { EmailMessage } from '../../core/application/ports/email-queue';
import type { EmailSender } from '../../core/application/ports/email-sender';
import { maskEmail } from '../../common/utils/mask-email';
import {
  AwsClientConfigurationError,
  toAwsServiceError,
} from '../aws/aws-errors';
import { AWS_SES_CLIENT } from '../aws/aws.tokens';

/**
 * SES v2 email sender.
 *
 * Credentials follow the AWS SDK default chain (IRSA in production). No static
 * keys are ever passed. The verified sender identity and configuration set
 * come from the resolved `email.ses.*` config namespace.
 */
@Injectable()
export class SesEmailSender implements EmailSender {
  private readonly logger = new Logger(SesEmailSender.name);

  constructor(
    @Inject(AWS_SES_CLIENT) private readonly ses: SESv2Client,
    private readonly config: ConfigService,
  ) {}

  async send(message: EmailMessage): Promise<void> {
    const fromAddress = (this.config.get<string>('email.ses.fromAddress', '') ?? '').trim();
    if (fromAddress.length === 0) {
      throw new AwsClientConfigurationError(
        'SES_FROM est requis pour envoyer un email via SES',
      );
    }

    const configurationSet = (
      this.config.get<string>('email.ses.configurationSet', '') ?? ''
    ).trim();

    try {
      await this.ses.send(
        new SendEmailCommand({
          FromEmailAddress: fromAddress,
          Destination: {
            ToAddresses: [message.to],
          },
          Content: {
            Simple: {
              Subject: { Data: message.subject },
              Body: { Text: { Data: message.text } },
            },
          },
          ...(configurationSet
            ? { ConfigurationSetName: configurationSet }
            : {}),
        }),
      );
    } catch (error) {
      throw toAwsServiceError('ses', error);
    }

    this.logger.log({
      message: 'Email sent via SES',
      to: maskEmail(message.to),
      subject: message.subject,
      ...(configurationSet ? { configurationSet } : {}),
    });
  }
}
