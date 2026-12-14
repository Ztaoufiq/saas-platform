import { SendEmailCommand, type SESv2Client } from '@aws-sdk/client-sesv2';
import type { ConfigService } from '@nestjs/config';
import {
  AwsClientConfigurationError,
  AwsServiceError,
} from '../aws/aws-errors';
import { SesEmailSender } from './ses-email.sender';

function configWith(values: {
  fromAddress?: string;
  configurationSet?: string;
}): ConfigService {
  return {
    get: (key: string, defaultValue?: unknown) => {
      if (key === 'email.ses.fromAddress') {
        return values.fromAddress ?? defaultValue;
      }
      if (key === 'email.ses.configurationSet') {
        return values.configurationSet ?? defaultValue;
      }
      return defaultValue;
    },
  } as ConfigService;
}

describe('SesEmailSender', () => {
  const message = {
    to: 'alice@example.com',
    subject: 'Welcome',
    text: 'Hello Alice',
  };

  const makeSes = () => ({ send: jest.fn() }) as unknown as SESv2Client;

  it('sends a simple text email through SES v2', async () => {
    const ses = makeSes();
    (ses.send as jest.Mock).mockResolvedValue({ MessageId: 'msg-1' });
    const sender = new SesEmailSender(
      ses,
      configWith({ fromAddress: 'noreply@example.com' }),
    );

    await sender.send(message);

    expect(ses.send).toHaveBeenCalledTimes(1);
    const command = (ses.send as jest.Mock).mock.calls[0][0] as SendEmailCommand;
    expect(command).toBeInstanceOf(SendEmailCommand);
    expect(command.input).toEqual({
      FromEmailAddress: 'noreply@example.com',
      Destination: { ToAddresses: ['alice@example.com'] },
      Content: {
        Simple: {
          Subject: { Data: 'Welcome' },
          Body: { Text: { Data: 'Hello Alice' } },
        },
      },
    });
  });

  it('adds the configuration set when configured', async () => {
    const ses = makeSes();
    (ses.send as jest.Mock).mockResolvedValue({});
    const sender = new SesEmailSender(
      ses,
      configWith({
        fromAddress: 'noreply@example.com',
        configurationSet: 'saas-prod',
      }),
    );

    await sender.send(message);

    const command = (ses.send as jest.Mock).mock.calls[0][0] as SendEmailCommand;
    expect(command.input.ConfigurationSetName).toBe('saas-prod');
  });

  it('maps SES failures to AwsServiceError', async () => {
    const ses = makeSes();
    (ses.send as jest.Mock).mockRejectedValue({
      name: 'ThrottlingException',
      message: 'Rate exceeded',
      $metadata: { httpStatusCode: 429 },
    });
    const sender = new SesEmailSender(
      ses,
      configWith({ fromAddress: 'noreply@example.com' }),
    );

    await expect(sender.send(message)).rejects.toBeInstanceOf(AwsServiceError);
    await expect(sender.send(message)).rejects.toMatchObject({
      service: 'ses',
      code: 'ThrottlingException',
      retryable: true,
    });
  });

  it('fails closed when SES_FROM is missing', async () => {
    const ses = makeSes();
    const sender = new SesEmailSender(ses, configWith({ fromAddress: '   ' }));

    await expect(sender.send(message)).rejects.toBeInstanceOf(
      AwsClientConfigurationError,
    );
    expect(ses.send).not.toHaveBeenCalled();
  });
});
