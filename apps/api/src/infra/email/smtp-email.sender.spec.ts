import { ConfigService } from '@nestjs/config';
import type { EmailMessage } from '../../core/application/ports/email-queue';
import { SmtpEmailSender } from './smtp-email.sender';

const mockSendMail = jest.fn().mockResolvedValue({ messageId: 'test-123' });

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({ sendMail: mockSendMail })),
}));

describe('SmtpEmailSender', () => {
  let sender: SmtpEmailSender;

  beforeEach(() => {
    jest.clearAllMocks();
    mockSendMail.mockResolvedValue({ messageId: 'test-123' });
    sender = new SmtpEmailSender({
      get: jest.fn((key: string, defaultValue?: unknown) => {
        const config: Record<string, unknown> = {
          'email.smtp.host': 'smtp.test.com',
          'email.smtp.port': 587,
          'email.smtp.secure': false,
          'email.smtp.user': 'user@test.com',
          'email.smtp.pass': 'secret',
          'email.from': 'noreply@test.com',
        };
        return config[key] ?? defaultValue;
      }),
    } as unknown as ConfigService);
  });

  it('sends an email with the correct properties', async () => {
    const message: EmailMessage = {
      to: 'member@acme.test',
      subject: 'Invitation',
      text: 'Bonjour',
    };

    await sender.send(message);

    expect(mockSendMail).toHaveBeenCalledWith({
      from: 'noreply@test.com',
      to: 'member@acme.test',
      subject: 'Invitation',
      text: 'Bonjour',
    });
  });

  it('propagates SMTP errors', async () => {
    mockSendMail.mockRejectedValue(new Error('Connection refused'));

    await expect(
      sender.send({ to: 'a@b.com', subject: 'test', text: 'body' }),
    ).rejects.toThrow('Connection refused');
  });

  it('uses default from address when email.from is not configured', async () => {
    const senderWithoutFrom = new SmtpEmailSender({
      get: jest.fn((key: string, defaultValue?: unknown) => {
        const config: Record<string, unknown> = {
          'email.smtp.host': 'smtp.test.com',
          'email.smtp.port': 587,
          'email.smtp.secure': false,
          'email.smtp.user': '',
          'email.smtp.pass': '',
        };
        return config[key] ?? defaultValue;
      }),
    } as unknown as ConfigService);

    const message: EmailMessage = {
      to: 'a@b.com',
      subject: 'test',
      text: 'body',
    };

    await senderWithoutFrom.send(message);

    expect(mockSendMail).toHaveBeenCalledWith(
      expect.objectContaining({ from: 'noreply@saas.local' }),
    );
  });
});
