import { Logger } from '@nestjs/common';
import type { Job } from 'bullmq';
import type { EmailMessage } from '../../core/application/ports/email-queue';
import type { EmailSender } from '../../core/application/ports/email-sender';
import { EmailProcessor } from './email.processor';

describe('EmailProcessor', () => {
  const emailSender: EmailSender = { send: jest.fn() };

  const processor = new EmailProcessor(emailSender);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('appelle le sender avec les données du job', async () => {
    const data: EmailMessage = {
      to: 'member@acme.test',
      subject: 'Invitation — SaaS Plateforme',
      text: 'Bonjour Member',
    };
    const loggerSpy = jest
      .spyOn(Logger.prototype, 'log')
      .mockImplementation(() => undefined);
    const job = { data } as Job<EmailMessage>;

    await processor.process(job);

    expect(emailSender.send).toHaveBeenCalledWith(data);
    expect(loggerSpy).toHaveBeenCalled();
    loggerSpy.mockRestore();
  });

  it('propage l’erreur quand l’envoi échoue', async () => {
    (emailSender.send as jest.Mock).mockRejectedValue(
      new Error('smtp unavailable'),
    );
    const job = { data: {} as EmailMessage } as Job<EmailMessage>;

    await expect(processor.process(job)).rejects.toThrow('smtp unavailable');
  });
});
