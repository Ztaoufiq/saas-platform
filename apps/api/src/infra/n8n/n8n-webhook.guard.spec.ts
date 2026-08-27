import { ConfigService } from '@nestjs/config';
import { N8nWebhookGuard } from './n8n-webhook.guard';

describe('N8nWebhookGuard', () => {
  const mockConfig = {
    get: jest.fn(),
  } as unknown as ConfigService;

  beforeEach(() => {
    jest.clearAllMocks();
  });

  function createContext(headers: Record<string, unknown>) {
    return {
      switchToHttp: () => ({
        getRequest: () => ({
          headers,
          ip: '127.0.0.1',
        }),
      }),
    } as never;
  }

  it('allows request in non-production when webhook secret is not configured', () => {
    (mockConfig.get as jest.Mock).mockReturnValue('');
    const guard = new N8nWebhookGuard(mockConfig);

    const result = guard.canActivate(
      createContext({ 'x-webhook-secret': 'anything' }),
    );

    expect(result).toBe(true);
  });

  it('rejects request in production when webhook secret is not configured', () => {
    const previous = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try {
      (mockConfig.get as jest.Mock).mockReturnValue('');
      const guard = new N8nWebhookGuard(mockConfig);

      const result = guard.canActivate(createContext({}));

      expect(result).toBe(false);
    } finally {
      process.env.NODE_ENV = previous;
    }
  });

  it('allows request with valid webhook secret', () => {
    (mockConfig.get as jest.Mock).mockReturnValue('valid-secret');
    const guard = new N8nWebhookGuard(mockConfig);

    const result = guard.canActivate(
      createContext({ 'x-webhook-secret': 'valid-secret' }),
    );

    expect(result).toBe(true);
  });

  it('allows request with valid x-n8n-secret header', () => {
    (mockConfig.get as jest.Mock).mockReturnValue('valid-secret');
    const guard = new N8nWebhookGuard(mockConfig);

    const result = guard.canActivate(
      createContext({ 'x-n8n-secret': 'valid-secret' }),
    );

    expect(result).toBe(true);
  });

  it('rejects request with invalid webhook secret', () => {
    (mockConfig.get as jest.Mock).mockReturnValue('valid-secret');
    const guard = new N8nWebhookGuard(mockConfig);

    const result = guard.canActivate(
      createContext({ 'x-webhook-secret': 'wrong-secret' }),
    );

    expect(result).toBe(false);
  });

  it('rejects request with no secret header when secret is configured', () => {
    (mockConfig.get as jest.Mock).mockReturnValue('valid-secret');
    const guard = new N8nWebhookGuard(mockConfig);

    const result = guard.canActivate(createContext({}));

    expect(result).toBe(false);
  });

  it('rejects request with an array-valued secret header', () => {
    (mockConfig.get as jest.Mock).mockReturnValue('valid-secret');
    const guard = new N8nWebhookGuard(mockConfig);

    const result = guard.canActivate(
      createContext({ 'x-webhook-secret': ['valid-secret'] }),
    );

    expect(result).toBe(false);
  });

  it('rejects request with an empty secret header', () => {
    (mockConfig.get as jest.Mock).mockReturnValue('valid-secret');
    const guard = new N8nWebhookGuard(mockConfig);

    const result = guard.canActivate(
      createContext({ 'x-webhook-secret': '' }),
    );

    expect(result).toBe(false);
  });

  it('rejects request with a secret of different length (timing-safe comparison)', () => {
    (mockConfig.get as jest.Mock).mockReturnValue('valid-secret');
    const guard = new N8nWebhookGuard(mockConfig);

    const result = guard.canActivate(
      createContext({ 'x-webhook-secret': 'short' }),
    );

    expect(result).toBe(false);
  });
});