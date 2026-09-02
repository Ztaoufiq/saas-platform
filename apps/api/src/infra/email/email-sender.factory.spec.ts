import type { ConfigService } from '@nestjs/config';
import { createEmailSender } from './email-sender.factory';
import { LoggerEmailSender } from './logger-email.sender';
import { SmtpEmailSender } from './smtp-email.sender';

describe('createEmailSender', () => {
  function configWith(smtpHost: string | undefined): ConfigService {
    return {
      get: (key: string, defaultValue?: unknown) => {
        if (key === 'email.smtp.host') return smtpHost;
        return defaultValue;
      },
    } as ConfigService;
  }

  it('returns the SMTP sender when an SMTP host is configured', () => {
    const sender = createEmailSender(configWith('smtp.example.com'));

    expect(sender).toBeInstanceOf(SmtpEmailSender);
  });

  it('returns the logger sender when no SMTP host is configured', () => {
    const sender = createEmailSender(configWith(undefined));

    expect(sender).toBeInstanceOf(LoggerEmailSender);
  });

  it('returns the logger sender for an empty host', () => {
    const sender = createEmailSender(configWith(''));

    expect(sender).toBeInstanceOf(LoggerEmailSender);
  });
});
