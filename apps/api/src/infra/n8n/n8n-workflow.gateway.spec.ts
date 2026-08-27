import { ConfigService } from '@nestjs/config';
import { HttpN8nGateway } from './n8n-workflow.gateway';

describe('HttpN8nGateway', () => {
  const mockHttpClient = {
    post: jest.fn(),
  };
  const mockConfig = {
    get: jest.fn(),
  } as unknown as ConfigService;

  const gateway = new HttpN8nGateway(mockHttpClient, mockConfig);

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('sends POST request with correct headers and returns success', async () => {
    (mockConfig.get as jest.Mock).mockReturnValue('secret-123');
    mockHttpClient.post.mockResolvedValue({
      data: { executionId: 'exec-1' },
      status: 200,
    });

    const result = await gateway.triggerWorkflow({
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      tenantId: 'tenant-a',
      eventType: 'user.registered',
      payload: { userId: 'user-1' },
    });

    expect(result).toEqual({
      success: true,
      executionId: 'exec-1',
    });
    expect(mockHttpClient.post).toHaveBeenCalledWith(
      'https://n8n.example.com/webhook/abc123',
      expect.objectContaining({
        tenantId: 'tenant-a',
        eventType: 'user.registered',
        payload: { userId: 'user-1' },
        timestamp: expect.any(String),
      }),
      {
        headers: expect.objectContaining({
          'Content-Type': 'application/json',
          'X-Tenant-Id': 'tenant-a',
          'X-Event-Type': 'user.registered',
          'X-Webhook-Secret': 'secret-123',
        }),
      },
    );
  });

  it('omits X-Webhook-Secret when secret is not configured', async () => {
    (mockConfig.get as jest.Mock).mockReturnValue('');
    mockHttpClient.post.mockResolvedValue({ data: {}, status: 200 });

    await gateway.triggerWorkflow({
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      tenantId: 'tenant-a',
      eventType: 'user.registered',
      payload: {},
    });

    expect(mockHttpClient.post).toHaveBeenCalledWith(
      expect.any(String),
      expect.any(Object),
      {
        headers: expect.not.objectContaining({
          'X-Webhook-Secret': expect.anything(),
        }),
      },
    );
  });

  it('returns error result when HTTP request fails', async () => {
    (mockConfig.get as jest.Mock).mockReturnValue('');
    mockHttpClient.post.mockRejectedValue(new Error('Connection refused'));

    const result = await gateway.triggerWorkflow({
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      tenantId: 'tenant-a',
      eventType: 'user.registered',
      payload: {},
    });

    expect(result).toEqual({
      success: false,
      error: 'Connection refused',
    });
  });

  it('returns failure for non-2xx status codes', async () => {
    (mockConfig.get as jest.Mock).mockReturnValue('');
    mockHttpClient.post.mockResolvedValue({
      data: { error: 'Not found' },
      status: 404,
    });

    const result = await gateway.triggerWorkflow({
      webhookUrl: 'https://n8n.example.com/webhook/abc123',
      tenantId: 'tenant-a',
      eventType: 'user.registered',
      payload: {},
    });

    expect(result).toEqual({
      success: false,
      error: undefined,
    });
  });
});
