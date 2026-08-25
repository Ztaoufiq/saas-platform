import { Logger } from '@nestjs/common';
import type { EmailMessage } from '../../core/application/ports/email-queue';
import { LoggerEmailSender } from './logger-email.sender';

describe('LoggerEmailSender', () => {
  const sender = new LoggerEmailSender();

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it('does not throw and logs the message with masked PII', async () => {
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const message: EmailMessage = {
      to: 'member@acme.test',
      subject: 'Invitation — SaaS Plateforme',
      text: 'Bonjour Member',
    };

    await expect(sender.send(message)).resolves.toBeUndefined();
    expect(loggerSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        message: 'Email logged (stub)',
        to: 'm***r@acme.test',
        subject: 'Invitation — SaaS Plateforme',
      }),
    );
  });
});
