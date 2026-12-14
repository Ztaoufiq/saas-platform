import type { SESv2Client } from '@aws-sdk/client-sesv2';
import type { ConfigService } from '@nestjs/config';
import { EmailProvider } from '../../config/email-provider';
import { createEmailSender } from './email-sender.factory';
import { LoggerEmailSender } from './logger-email.sender';
import { SesEmailSender } from './ses-email.sender';
import { SmtpEmailSender } from './smtp-email.sender';

describe('createEmailSender', () => {
  function configWith(values: {
    provider?: EmailProvider;
    smtpHost?: string;
  }): ConfigService {
    return {
      get: (key: string, defaultValue?: unknown) => {
        if (key === 'email.provider') return values.provider;
        if (key === 'email.smtp.host') return values.smtpHost;
        return defaultValue;
      },
    } as ConfigService;
  }

  const sesClient = { send: jest.fn() } as unknown as SESv2Client;

  it('returns the SES sender when EMAIL_PROVIDER=ses', () => {
    const sender = createEmailSender(
      configWith({ provider: EmailProvider.Ses, smtpHost: 'smtp.example.com' }),
      { sesClient },
    );

    expect(sender).toBeInstanceOf(SesEmailSender);
  });

  it('requires the SES client when EMAIL_PROVIDER=ses', () => {
    expect(() =>
      createEmailSender(configWith({ provider: EmailProvider.Ses })),
    ).toThrow('EMAIL_PROVIDER=ses requires an AWS SES client');
  });

  it('returns the SMTP sender when EMAIL_PROVIDER=smtp', () => {
    const sender = createEmailSender(configWith({ provider: EmailProvider.Smtp }));

    expect(sender).toBeInstanceOf(SmtpEmailSender);
  });

  it('returns the logger sender when EMAIL_PROVIDER=logger', () => {
    const sender = createEmailSender(
      configWith({ provider: EmailProvider.Logger, smtpHost: 'smtp.example.com' }),
    );

    expect(sender).toBeInstanceOf(LoggerEmailSender);
  });

  it('falls back to SMTP when the provider is absent and an SMTP host is set', () => {
    const sender = createEmailSender(
      configWith({ smtpHost: 'smtp.example.com' }),
    );

    expect(sender).toBeInstanceOf(SmtpEmailSender);
  });

  it('falls back to the logger when the provider is absent and no SMTP host is set', () => {
    const sender = createEmailSender(configWith({}));

    expect(sender).toBeInstanceOf(LoggerEmailSender);
  });

  it('falls back to the logger for an empty SMTP host', () => {
    const sender = createEmailSender(configWith({ smtpHost: '' }));

    expect(sender).toBeInstanceOf(LoggerEmailSender);
  });
});
